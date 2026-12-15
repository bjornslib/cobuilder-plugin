import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT, toolResultTexts } from "../test_support/oversight_modules.ts";
import { LAST_RESPONSE, SESSION_TEXT } from "../test_support/pi_session_file.ts";
import { fakeProcessPort, READ_OUTPUT } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, CONTINUE_TEXT, loadReplyAskGate, messageLine, REPLY_TEXT, sessionTextAt, type SteerGate, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 10, the host that composes slices 1 to 12 for route R2a. The tests run it offline: a fake route (no pi-env, no ssh), a fake process port
// (the machine of the team lead), a fake notifier, a real Durable store on a SQLite file, and a scripted orchestrator model that makes the tool calls.
// The live run of the probe uses the same host with the real route (`createRpcTeamLeadRoute`) and a real model.

const NOW = 1_700_000_000_000;
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "oversight-host-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

const steer = (stop: SeenStop, overrides: Record<string, unknown> = {}): PlannedCall => ({
	name: "steer_team_lead",
	args: { childId: stop.childId, text: CONTINUE_TEXT, followsD1: true, stepIds: [1], readingHash: stop.readingHash, ...overrides },
});

/** One host on a fresh store. `plan` says what the scripted orchestrator does for each stop that it sees. */
async function openHost(plan: (stop: SeenStop, index: number) => PlannedCall, readOutput: object = STEERABLE_READ_OUTPUT, started = true, gate?: SteerGate) {
	const startOversightHost = await loadStartOversightHost();
	const model = steeringModel(plan);
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	const output: Record<string, unknown> = structuredClone(readOutput) as Record<string, unknown>;
	const { port, calls: portCalls } = fakeProcessPort(files, output);
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: model.models,
		route: fake.route,
		ports: port,
		notifier: notifications.notifier,
		now: () => NOW,
		...(gate === undefined ? {} : { gate }),
	});
	open.push(host.harness);
	if (started) await host.startTeamLead("Fix the reader queue");
	const waitingWorkReport = await loadWaitingWorkReport();
	return { host, model, files, output, portCalls, fake, notifications, report: () => waitingWorkReport(storeFile) };
}

type Opened = Awaited<ReturnType<typeof openHost>>;

const toolResults = (o: Opened) => toolResultTexts(o.host.harness, o.host.orchestratorId);
const stopInputs = (o: Opened) => textsOf(o.host.harness, o.host.orchestratorId, "user").then((texts) => texts.filter((text) => text.includes("<team-lead-data")));
const firstToolResult = (o: Opened) =>
	waitUntil(
		() => toolResults(o),
		(texts) => texts.length >= 1,
	).then((texts) => texts[0] ?? "");

/** The Pi session file at the stop of leaf m5, and the `priority read` output that names that leaf. */
function advanceToSecondStop(o: Opened): void {
	o.files[TEAM_LEAD_FILE] = sessionTextAt([messageLine("m5", "m4", "assistant", [{ type: "text", text: "The marks now sit in the session store." }])]);
	o.output.leaf_id = "m5";
}

describe("startOversightHost", () => {
	it("gives its stop handler to the route before it returns", async () => {
		const o = await openHost(() => undefined, STEERABLE_READ_OUTPUT, false);
		expect(o.fake.hasStopHandler).toBe(true);
	});

	it("starts a team lead through the route with the task, and returns the id and the session file that the route gives", async () => {
		const o = await openHost(() => undefined, STEERABLE_READ_OUTPUT, false);
		const started = await o.host.startTeamLead("Fix the reader queue");
		expect(o.fake.started).toEqual(["Fix the reader queue"]);
		expect(started).toEqual({ childId: CHILD_ID, sessionFile: TEAM_LEAD_FILE });
	});

	it("offers the orchestrator the tools steer_team_lead and session_transcript", async () => {
		const o = await openHost(() => undefined);
		await o.fake.stop("m4");
		await waitUntil(
			async () => o.model.calls.length,
			(count) => count >= 1,
		);
		const offered = o.model.calls.at(-1)?.toolNames ?? [];
		expect(offered).toEqual(expect.arrayContaining(["steer_team_lead", "session_transcript"]));
	});
});

describe("a stop of the team lead", () => {
	it("admits one quoted child reading to the orchestrator, with the Reading and the full last response", async () => {
		const o = await openHost(() => undefined);
		o.files[TEAM_LEAD_FILE] = SESSION_TEXT;
		await o.fake.stop("m4");
		const inputs = await waitUntil(
			() => stopInputs(o),
			(found) => found.length >= 1,
		);
		expect(inputs).toHaveLength(1);
		expect(inputs[0]).toContain(`<team-lead-data childId="${CHILD_ID}">`);
		expect(inputs[0]).toContain(LAST_RESPONSE);
		expect(o.portCalls.some((call) => call.argv.includes("priority") && call.argv.includes("read"))).toBe(true);
	});

	it("admits no second input when the route reports the same stop again", async () => {
		const o = await openHost(() => undefined);
		await o.fake.stop("m4");
		await waitUntil(
			() => textsOf(o.host.harness, o.host.orchestratorId, "assistant"),
			(texts) => texts.includes("Stop noted"),
		);
		await o.fake.stop("m4");
		await settle(300);
		expect(await stopInputs(o)).toHaveLength(1);
		expect(o.model.calls.filter((call) => call.lastText.includes("<team-lead-data"))).toHaveLength(1);
	});
});

describe("steer_team_lead on ALLOW", () => {
	it("sends the steer once through the route, and the tool result names the outcome sent", async () => {
		const o = await openHost((stop) => steer(stop));
		await o.fake.stop("m4");
		expect(await firstToolResult(o)).toMatch(/sent/);
		await settle(200);
		expect(o.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: CONTINUE_TEXT }]);
		expect(o.notifications.sent).toHaveLength(0);
	});

	it("writes the authorization record before the send, and sets sentAt after it", async () => {
		const o = await openHost((stop) => steer(stop));
		o.fake.observeSteers(() => o.report().pendingSteers);
		await o.fake.stop("m4");
		await firstToolResult(o);
		expect(o.fake.steered).toHaveLength(1);
		expect(o.fake.steered[0]?.pendingAtSend).toEqual([expect.objectContaining({ childId: CHILD_ID, followsD1: true, ruleId: "steer-d1-continue", sentAt: null })]);
		expect(authorizationRecordsOf(storeFile)).toEqual([expect.objectContaining({ childId: CHILD_ID, ruleId: "steer-d1-continue", at: NOW, sentAt: NOW })]);
		expect(o.report().pendingSteers).toEqual([]);
	});

	it("takes the readingHash of the newest stop: a steer after a second stop is sent, with the hash of the second Reading", async () => {
		const o = await openHost((stop, index) => (index === 0 ? undefined : steer(stop)));
		await o.fake.stop("m4");
		await waitUntil(
			() => textsOf(o.host.harness, o.host.orchestratorId, "assistant"),
			(texts) => texts.includes("Stop noted"),
		);
		advanceToSecondStop(o);
		await o.fake.stop("m5");
		expect(await firstToolResult(o)).toMatch(/sent/);
		await settle(200);
		expect(o.fake.steered).toHaveLength(1);
		expect((await stopInputs(o)).length).toBe(2);
	});
});

describe("steer_team_lead on ASK or DENY", () => {
	it("sends nothing and writes no record for an edited steer text (ASK), opens one attention item, and tells the orchestrator blocked", async () => {
		// Since 2026-12-15 (ADR-0054) a reply of the orchestrator passes by orchestrator-reply: this scene runs with that rule set to ASK.
		const o = await openHost((stop) => steer(stop, { text: `${CONTINUE_TEXT} Also run the linter.` }), STEERABLE_READ_OUTPUT, true, await loadReplyAskGate());
		await o.fake.stop("m4");
		expect(await firstToolResult(o)).toMatch(/blocked/);
		await settle(200);
		expect(o.fake.steered).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK" })]);
		expect(o.report().attention).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK" })]);
	});

	it("sends nothing for a team lead that needs the engineer (DENY), and opens one attention item", async () => {
		const o = await openHost((stop) => steer(stop), READ_OUTPUT);
		await o.fake.stop("m4");
		expect(await firstToolResult(o)).toMatch(/blocked/);
		await settle(200);
		expect(o.fake.steered).toEqual([]);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "DENY" })]);
		expect(o.report().attention).toHaveLength(1);
	});

	it("sends nothing for a readingHash that is not the newest Reading (DENY)", async () => {
		const o = await openHost((stop) => steer(stop, { readingHash: "hash-of-an-older-reading" }));
		await o.fake.stop("m4");
		expect(await firstToolResult(o)).toMatch(/blocked/);
		await settle(200);
		expect(o.fake.steered).toEqual([]);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ verdict: "DENY" })]);
	});

	it("sends nothing for a team lead that the host did not start (DENY)", async () => {
		const o = await openHost((stop) => steer(stop, { childId: "team-lead-99" }));
		await o.fake.stop("m4");
		expect(await firstToolResult(o)).toMatch(/blocked/);
		await settle(200);
		expect(o.fake.steered).toEqual([]);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ childId: "team-lead-99", verdict: "DENY" })]);
	});
});

// Slice 22, live run follow-up: the orchestrator told the engineer a wrong reason for a blocked steer, because the tool result said only "blocked".
// The result now names the verdict and the rule id of the gate decision. The tests read those two tokens, never the sentence around them.
describe("steer_team_lead tells the orchestrator why a steer is blocked", () => {
	it("names the verdict ASK and the rule orchestrator-reply when the engineer turned the reply rule to ASK", async () => {
		const reply = (stop: SeenStop) => steer(stop, { text: REPLY_TEXT, followsD1: false, stepIds: undefined });
		const o = await openHost(reply, STEERABLE_READ_OUTPUT, true, await loadReplyAskGate());
		await o.fake.stop("m4");
		const result = await firstToolResult(o);
		expect(result).toMatch(/blocked/);
		expect(result).toContain("ASK");
		expect(result).toContain("orchestrator-reply");
		expect(o.fake.steered).toEqual([]);
	});

	it("names the verdict DENY and the rule stale-reading when the call names a readingHash that is not the newest", async () => {
		const o = await openHost((stop) => steer(stop, { readingHash: "hash-of-an-older-reading" }));
		await o.fake.stop("m4");
		const result = await firstToolResult(o);
		expect(result).toMatch(/blocked/);
		expect(result).toContain("DENY");
		expect(result).toContain("stale-reading");
	});
});

describe("session_transcript", () => {
	const lookup = (stop: SeenStop, args: Record<string, unknown>): PlannedCall => ({ name: "session_transcript", args: { childId: stop.childId, ...args } });

	it("returns the raw lines that match the search, quoted in one team-lead data block", async () => {
		const o = await openHost((stop) => lookup(stop, { search: "Two tests fail" }));
		await o.fake.stop("m4");
		const result = await firstToolResult(o);
		expect(result).toContain(`<team-lead-data childId="${CHILD_ID}">`);
		expect(result).toContain('"id":"m3"');
		expect(result).toContain("Two tests fail.");
		expect(result).not.toContain("Fix the reader queue");
	});

	it("changes nothing in the store and sends no steer", async () => {
		const o = await openHost((stop) => lookup(stop, { from: 1, to: 2 }));
		await o.fake.stop("m4");
		await firstToolResult(o);
		expect(o.fake.steered).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect(o.report().attention).toEqual([]);
	});

	it("gives an error result for a team lead that the host did not start, and the orchestrator still answers", async () => {
		const o = await openHost((stop) => lookup(stop, { childId: "team-lead-99" }));
		await o.fake.stop("m4");
		expect(await firstToolResult(o)).toContain("team-lead-99");
		await waitUntil(
			() => textsOf(o.host.harness, o.host.orchestratorId, "assistant"),
			(texts) => texts.some((text) => text.startsWith("Tool result:")),
		);
	});
});
