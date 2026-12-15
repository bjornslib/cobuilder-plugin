import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { loadStartHost, loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel, type ScriptedModel } from "../test_support/scripted_model.ts";
import {
	CHILD_ID,
	CONTINUE_TEXT,
	continueCall,
	loadReplyAskGate,
	loadSteerGate,
	loadSteerTeamLead,
	messageLine,
	NEWEST_HASH,
	type OrchestratorState,
	type GateDecision,
	type SteerCall,
	type SteerDeps,
	sessionTextAt,
	sessionTextWithEarlier,
	STOP_LEAF,
	stateOf,
	steerableReading,
	TEAM_LEAD_FILE,
} from "../test_support/steer_gate_modules.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 9, the steer tool. `steerTeamLead(call, deps)` runs the gate, and it sends only on ALLOW. The order on ALLOW is fixed:
//   write the authorization record (sentAt null) -> check that the readingHash of the decision is still the newest -> look for a steer that
//   an earlier run sent -> send through the route -> set sentAt.
// The tests use a real Durable store (the slice 1 host on the scripted model) and read it with the waiting-work report of slice 3,
// so a record that this tool writes shows up as a pending steer. The route is a fake. Registering the Durable tool `steer_team_lead`
// with its beforeTool hook is the work of the slice that composes the host, as for `session_transcript` (slice 8).
//
// The reading of slice 9 for a route that fails: a steer that the route refuses, or a route that throws, makes `steerTeamLead` throw
// (the tool then gives the orchestrator an error result), and the record stays pending: a failure after the write never loses the record.

const NOW = 1_700_000_000_000;
const STATE = stateOf([steerableReading()]);

let dir: string;
let storeFile: string;
let model: ScriptedModel;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "steer-team-lead-"));
	storeFile = join(dir, "store.sqlite");
	model = scriptedModel();
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openHost(): Promise<Harness> {
	const startHost = await loadStartHost();
	const { harness } = await startHost({ storeFile, model: SCRIPTED_MODEL, models: model.models });
	open.push(harness);
	return harness;
}

async function closeHost(harness: Harness): Promise<void> {
	open.splice(open.indexOf(harness), 1);
	await harness.close(context);
}

type Sent = { childId: string; text: string; pendingAtSend: object[] };

/** A fake route. `answer` gives the steer answer or throws. `sent` lists each steer, and the pending steers that the store showed at that moment. */
async function makeRoute(answer: (text: string) => Promise<"queued" | "refused"> | "queued" | "refused" = () => "queued") {
	const waitingWorkReport = await loadWaitingWorkReport();
	const sent: Sent[] = [];
	const route = {
		async steer(childId: string, text: string) {
			sent.push({ childId, text, pendingAtSend: waitingWorkReport(storeFile).pendingSteers });
			return answer(text);
		},
	};
	return { route, sent, waitingWorkReport };
}

/** The session file of the fake machine is `files`; a test edits it to show what Pi stored. */
function depsOf(harness: Harness, route: SteerDeps["route"], files: Record<string, string>, extra: Partial<SteerDeps> = {}): SteerDeps {
	return { state: () => STATE, route, harness, ports: fakeProcessPort(files).port, now: () => NOW, ...extra };
}

const filesAtStop = (): Record<string, string> => ({ [TEAM_LEAD_FILE]: sessionTextAt() });

async function decisionFor(call: SteerCall, state: OrchestratorState = STATE): Promise<GateDecision> {
	return (await loadSteerGate())(call, state);
}

describe("ALLOW: the record, then the send", () => {
	it("sends the steer once, through the route, and returns sent", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		const outcome = await steerTeamLead(continueCall(), depsOf(harness, route, filesAtStop()));
		expect(outcome).toBe("sent");
		expect(sent.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: CONTINUE_TEXT }]);
	});

	it("writes the authorization record before the send: the store shows a pending steer at the moment of the send", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		const call = continueCall({ stepIds: [1] });
		const decision = await decisionFor(call);
		await steerTeamLead(call, depsOf(harness, route, filesAtStop()));
		expect(sent).toHaveLength(1);
		expect(sent[0]?.pendingAtSend).toEqual([
			expect.objectContaining({ childId: CHILD_ID, actionHash: decision.actionHash, readingHash: NEWEST_HASH, followsD1: true, ruleId: "steer-d1-continue", at: NOW, sentAt: null }),
		]);
	});

	it("sets sentAt when the route answers queued: no pending steer is left, and the record keeps its other fields", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, waitingWorkReport } = await makeRoute();
		const decision = await decisionFor(continueCall());
		let clock = NOW;
		const deps = depsOf(harness, route, filesAtStop(), { now: () => clock++ });
		await steerTeamLead(continueCall(), deps);
		expect(waitingWorkReport(storeFile).pendingSteers).toEqual([]);
		const records = authorizationRecordsOf(storeFile);
		expect(records).toHaveLength(1);
		expect(records[0]).toMatchObject({ childId: CHILD_ID, actionHash: decision.actionHash, readingHash: NEWEST_HASH, followsD1: true });
		expect(records[0]?.at).toBeGreaterThanOrEqual(NOW);
		expect(typeof records[0]?.sentAt).toBe("number");
		expect(records[0]?.sentAt).toBeGreaterThanOrEqual(NOW);
	});

	it("writes no record for a steer that is not a D1 step sent unchanged: followsD1 false gives ASK", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		// A reply of the orchestrator passes by orchestrator-reply since 2026-12-15 (ADR-0054): this scene uses a policy where that rule says ASK.
		const outcome = await steerTeamLead(continueCall({ followsD1: false }), depsOf(harness, route, filesAtStop(), { gate: await loadReplyAskGate() }));
		expect(outcome).toBe("blocked");
		expect(sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
	});

	it("sends the same steer a second time as duplicate, with no second send and no second record", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		const deps = depsOf(harness, route, filesAtStop());
		expect(await steerTeamLead(continueCall(), deps)).toBe("sent");
		expect(await steerTeamLead(continueCall(), deps)).toBe("duplicate");
		expect(sent).toHaveLength(1);
		expect(authorizationRecordsOf(storeFile)).toHaveLength(1);
	});

	it("sends a steer with the same text again when the same text sits only before the stop in the session file", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		const files = { [TEAM_LEAD_FILE]: sessionTextWithEarlier(CONTINUE_TEXT) };
		expect(await steerTeamLead(continueCall(), depsOf(harness, route, files))).toBe("sent");
		expect(sent).toHaveLength(1);
	});
});

describe("a failure after the write leaves a pending steer", () => {
	it("keeps the record pending when the route throws, and the call throws", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent, waitingWorkReport } = await makeRoute(() => {
			throw new Error("the Pi process ended");
		});
		const decision = await decisionFor(continueCall());
		await expect(steerTeamLead(continueCall(), depsOf(harness, route, filesAtStop()))).rejects.toThrow();
		expect(sent).toHaveLength(1);
		expect(waitingWorkReport(storeFile).pendingSteers).toEqual([expect.objectContaining({ actionHash: decision.actionHash, sentAt: null })]);
	});

	it("keeps the record pending when the route refuses the steer, and the call throws", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, waitingWorkReport } = await makeRoute(() => "refused");
		await expect(steerTeamLead(continueCall(), depsOf(harness, route, filesAtStop()))).rejects.toThrow();
		expect(waitingWorkReport(storeFile).pendingSteers).toHaveLength(1);
	});

	it("sends a pending steer again when the session file does not hold it", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		let fail = true;
		const { route, sent, waitingWorkReport } = await makeRoute(() => {
			if (fail) throw new Error("the Pi process ended");
			return "queued";
		});
		const deps = depsOf(harness, route, filesAtStop());
		await expect(steerTeamLead(continueCall(), deps)).rejects.toThrow();
		fail = false;
		expect(await steerTeamLead(continueCall(), deps)).toBe("sent");
		expect(sent).toHaveLength(2);
		expect(waitingWorkReport(storeFile).pendingSteers).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toHaveLength(1);
	});
});

describe("after a host restart the same steer is not sent twice", () => {
	it("finds the steer in the session file, sends nothing, returns duplicate, and clears the pending steer", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const files = filesAtStop();
		const first = await openHost();
		// The first host dies after Pi took the steer and before the host set sentAt: the file holds the steer, and the record is pending.
		const { route: dying } = await makeRoute(async (text) => {
			files[TEAM_LEAD_FILE] = sessionTextAt([messageLine("m5", STOP_LEAF, "user", text)]);
			throw new Error("the host died");
		});
		await expect(steerTeamLead(continueCall(), depsOf(first, dying, files))).rejects.toThrow();
		const waitingWorkReport = await loadWaitingWorkReport();
		expect(waitingWorkReport(storeFile).pendingSteers).toHaveLength(1);
		await closeHost(first);

		const second = await openHost();
		const { route, sent } = await makeRoute();
		expect(await steerTeamLead(continueCall(), depsOf(second, route, files))).toBe("duplicate");
		expect(sent).toEqual([]);
		expect(waitingWorkReport(storeFile).pendingSteers).toEqual([]);
		const records = authorizationRecordsOf(storeFile);
		expect(records).toHaveLength(1);
		expect(typeof records[0]?.sentAt).toBe("number");
	});

	it("keeps a sent record sent across a restart: the same steer is duplicate, and nothing is sent", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const files = filesAtStop();
		const first = await openHost();
		const { route: firstRoute, sent: firstSent } = await makeRoute();
		expect(await steerTeamLead(continueCall(), depsOf(first, firstRoute, files))).toBe("sent");
		expect(firstSent).toHaveLength(1);
		await closeHost(first);

		const second = await openHost();
		const { route, sent } = await makeRoute();
		expect(await steerTeamLead(continueCall(), depsOf(second, route, files))).toBe("duplicate");
		expect(sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toHaveLength(1);
	});
});

describe("stale: the readingHash is checked just before the send", () => {
	it("sends nothing and returns stale when a newer Reading arrived after the gate decided", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		const newer: OrchestratorState = stateOf([steerableReading({}, { readingHash: "hash-newer", leafId: "m9" })]);
		let reads = 0;
		// The first read is the one for the gate, which allows the steer. Every later read shows the newer Reading.
		const deps = depsOf(harness, route, filesAtStop(), { state: () => (reads++ === 0 ? STATE : newer) });
		expect(await steerTeamLead(continueCall(), deps)).toBe("stale");
		expect(sent).toEqual([]);
	});

	it("does not return stale when the newest Reading is the one that the gate saw", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route } = await makeRoute();
		expect(await steerTeamLead(continueCall(), depsOf(harness, route, filesAtStop(), { state: () => stateOf([steerableReading()]) }))).toBe("sent");
	});

	it("blocks a call that names an older readingHash at the gate, before any write", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		const outcome = await steerTeamLead(continueCall({ readingHash: "hash-older" }), depsOf(harness, route, filesAtStop()));
		expect(outcome).toBe("blocked");
		expect(sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
	});
});

describe("ASK and DENY send nothing", () => {
	it("ASK: an edited text returns blocked, sends nothing, writes no record, and tells onBlocked once", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent, waitingWorkReport } = await makeRoute();
		const blocked: { decision: GateDecision; childId: string }[] = [];
		const call = continueCall({ text: `${CONTINUE_TEXT} Then push the branch.` });
		// A reply of the orchestrator passes by orchestrator-reply since 2026-12-15 (ADR-0054): this scene uses a policy where that rule says ASK.
		const gate = await loadReplyAskGate();
		const deps = depsOf(harness, route, filesAtStop(), { gate, onBlocked: (decision, childId) => void blocked.push({ decision, childId }) });
		expect(await steerTeamLead(call, deps)).toBe("blocked");
		expect(sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect(waitingWorkReport(storeFile).pendingSteers).toEqual([]);
		expect(blocked).toEqual([{ decision: gate(call, STATE), childId: CHILD_ID }]);
		expect(blocked[0]?.decision.verdict).toBe("ASK");
	});

	it("DENY: a Reading with needs_human returns blocked, sends nothing, and tells onBlocked with the DENY decision", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		const state = stateOf([steerableReading({ needs_human: true })]);
		const blocked: GateDecision[] = [];
		const deps = depsOf(harness, route, filesAtStop(), { state: () => state, onBlocked: (decision) => void blocked.push(decision) });
		expect(await steerTeamLead(continueCall(), deps)).toBe("blocked");
		expect(sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect(blocked).toHaveLength(1);
		expect(blocked[0]).toMatchObject({ verdict: "DENY", ruleId: "needs-human-or-abstain" });
	});

	it("DENY: an unknown team lead returns blocked and sends nothing", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route, sent } = await makeRoute();
		const outcome = await steerTeamLead(continueCall({ childId: "team-lead-99" }), depsOf(harness, route, filesAtStop()));
		expect(outcome).toBe("blocked");
		expect(sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
	});

	it("does not tell onBlocked about an ALLOW", async () => {
		const steerTeamLead = await loadSteerTeamLead();
		const harness = await openHost();
		const { route } = await makeRoute();
		const blocked: GateDecision[] = [];
		const deps = depsOf(harness, route, filesAtStop(), { onBlocked: (decision) => void blocked.push(decision) });
		expect(await steerTeamLead(continueCall(), deps)).toBe("sent");
		expect(blocked).toEqual([]);
	});
});
