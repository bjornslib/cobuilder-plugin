import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost, type OversightHostOptions, STEERABLE_READ_OUTPUT, toolResultTexts } from "../test_support/oversight_modules.ts";
import { BROKEN_JSON, CORE_POLICY_FILE, editByHand, loadOpenPolicySource, type PolicySource, policyWithReply } from "../test_support/policy_source_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, type GateDecision, messageLine, REPLY_TEXT, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";

// policy-deciders slice 1, the policy file is the control. The oversight host takes the option `policy`, a policy source, and its steer gate
// decides each steer by `policy.current()`. The scene runs offline: a fake route, a fake process port, a fake notifier, a real Durable store,
// the scripted orchestrator model, and a real policy file in a temp folder that the test edits by hand while the host runs (no restart).

const NOW = 1_700_000_000_000;

let dir: string;
let storeFile: string;
let policyFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "oversight-policy-"));
	storeFile = join(dir, "store.sqlite");
	policyFile = `${storeFile}.policy.json`;
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

/** At each stop, the orchestrator sends a reply that is not a D1 step: the gate decides it by the rule orchestrator-reply. */
const reply = (stop: SeenStop): PlannedCall => ({
	name: "steer_team_lead",
	args: { childId: stop.childId, text: REPLY_TEXT, followsD1: false, readingHash: stop.readingHash },
});

async function openHost(source: PolicySource) {
	const startOversightHost = await loadStartOversightHost();
	const model = steeringModel(reply);
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	const output: Record<string, unknown> = structuredClone(STEERABLE_READ_OUTPUT) as Record<string, unknown>;
	const { port } = fakeProcessPort(files, output);
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const decisions: GateDecision[] = [];
	const options: OversightHostOptions & { policy: PolicySource; observe(event: { kind: string; decision?: GateDecision }): void } = {
		storeFile,
		model: SCRIPTED_MODEL,
		models: model.models,
		route: fake.route,
		ports: port,
		notifier: notifications.notifier,
		now: () => NOW,
		policy: source,
		observe: (event) => {
			if (event.kind === "steer_decided" && event.decision !== undefined) decisions.push(event.decision);
		},
	};
	const host = await startOversightHost(options);
	open.push(host.harness);
	await host.startTeamLead("Fix the reader queue");
	const waitingWorkReport = await loadWaitingWorkReport();
	let leaf = 4;
	/** The next stop of the team lead: a new leaf in the session file, so a new Reading with a new hash. */
	const nextStop = async (): Promise<void> => {
		if (leaf > 4) {
			const lines = Array.from({ length: leaf - 4 }, (_, i) => messageLine(`m${i + 5}`, `m${i + 4}`, "assistant", [{ type: "text", text: `Step ${i + 5} is done.` }]));
			files[TEAM_LEAD_FILE] = sessionTextAt(lines);
			output.leaf_id = `m${leaf}`;
		}
		const results = (await toolResultTexts(host.harness, host.orchestratorId)).length;
		await fake.stop(`m${leaf}`);
		leaf += 1;
		await waitUntil(
			() => toolResultTexts(host.harness, host.orchestratorId),
			(texts) => texts.length > results,
		);
	};
	return { host, fake, notifications, decisions, nextStop, report: () => waitingWorkReport(storeFile) };
}

async function openSource(): Promise<PolicySource> {
	const openPolicySource = await loadOpenPolicySource();
	return openPolicySource({ file: policyFile, defaultFile: CORE_POLICY_FILE, now: () => NOW, log: () => {} });
}

describe("the oversight host with the option policy", () => {
	it("with orchestrator-reply at ASK, a reply opens one attention item and sends nothing", async () => {
		editByHand(policyFile, policyWithReply("ASK"));
		const o = await openHost(await openSource());
		await o.nextStop();
		expect(o.decisions.at(-1)).toMatchObject({ verdict: "ASK", ruleId: "orchestrator-reply" });
		expect(o.fake.steered).toEqual([]);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK", ruleId: "orchestrator-reply" })]);
		expect(o.report().attention).toHaveLength(1);
	});

	it("after a hand edit to ALLOW, with no restart, the next reply reaches the team lead under orchestrator-reply", async () => {
		editByHand(policyFile, policyWithReply("ASK"));
		const o = await openHost(await openSource());
		await o.nextStop();
		expect(o.fake.steered).toEqual([]);
		editByHand(policyFile, policyWithReply("ALLOW"));
		await o.nextStop();
		expect(o.decisions.at(-1)).toMatchObject({ verdict: "ALLOW", ruleId: "orchestrator-reply" });
		expect(o.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: REPLY_TEXT }]);
		expect(authorizationRecordsOf(storeFile)).toEqual([expect.objectContaining({ childId: CHILD_ID, ruleId: "orchestrator-reply", sentAt: NOW })]);
		expect(o.notifications.sent).toHaveLength(1);
	});

	it("after a hand edit back to ASK, the next reply opens an item again", async () => {
		const o = await openHost(await openSource());
		await o.nextStop();
		expect(o.fake.steered).toHaveLength(1);
		editByHand(policyFile, policyWithReply("ASK"));
		await o.nextStop();
		expect(o.decisions.at(-1)).toMatchObject({ verdict: "ASK", ruleId: "orchestrator-reply" });
		expect(o.fake.steered).toHaveLength(1);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ verdict: "ASK", ruleId: "orchestrator-reply" })]);
	});

	it("with a file that does not load, each reply gets ASK and nothing reaches the team lead", async () => {
		const o = await openHost(await openSource());
		editByHand(policyFile, BROKEN_JSON);
		await o.nextStop();
		await o.nextStop();
		expect(o.decisions.map((decision) => decision.verdict)).toEqual(["ASK", "ASK"]);
		expect(o.fake.steered).toEqual([]);
		expect(o.notifications.sent.map((item) => item.verdict)).toEqual(["ASK", "ASK"]);
	});
});
