import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { markSent, writeAuthorizationRecord } from "../steer_delivery/authorization_record.ts";
import { ORCHESTRATOR_INSTRUCTIONS } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier, loadCloseAttention, loadOpenAttention } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { exportOf, loadStartHost } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost, toolResultTexts } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { CHILD_ID, type GateDecision, loadSteerGate, messageLine, type OrchestratorState, type SteerCall, sessionTextAt, stateOf, steerableReading, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 13, the orchestrator answers (epic-E6 decision of 2026-12-15, ADR-0054 "The orchestrator answers for the engineer").
//
// runLog(storeFile) reads the Durable store of the host, read-only, as the waiting-work report does, and gives
//   { closedByOrchestrator, sentToEngineer, followedD1 }:
//   - closedByOrchestrator: the authorization records of steers that were sent (sentAt set) with a rule other than `engineer-press`.
//   - sentToEngineer: the attention items that the store opened, open or closed (a press closes an item, and it still went to the engineer).
//   - followedD1: the records of sent steers with followsD1 true.
// A pending record (sentAt null) closes no stop. The design gives `runLog()`; the store needs a file, so this contract adds `storeFile`.
//
// The replay runs the oversight host offline on the fixed stops of fixtures/stops/ (the `priority read` output of each stop), with a
// scripted orchestrator model: on the first stop it sends the D1 continue step (a step with no text, so the steer text is "continue"),
// and on the second stop, a question that needs a person, it sends its own reply. The host takes its gate from the option `gate`;
// for another policy file the test gives `(call, state) => steerGate(call, state, policyFromFile(file))`.

type RunLog = (storeFile: string) => { closedByOrchestrator: number; sentToEngineer: number; followedD1: number };
type PolicyFile = { version: 1; rules: { id: string; kinds: string[]; verdict: string; scope?: string }[] };
type PolicyFromFile = (file: PolicyFile) => unknown;
type SteerGateWithPolicy = (call: SteerCall, state: OrchestratorState, policy?: unknown) => GateDecision;
type StartHostWithGate = (options: Record<string, unknown>) => Promise<{ harness: Harness; orchestratorId: string; startTeamLead(task: string): Promise<unknown> }>;

const loadRunLog = () => exportOf<RunLog>("../orchestrator_judgement/decision_run_log.ts", "runLog");
const loadPolicyFromFile = () => exportOf<PolicyFromFile>("../../../core/policy_execution/priority_policy.ts", "policyFromFile");

const HERE = fileURLToPath(new URL(".", import.meta.url));
const PRIORITY_DEV = join(HERE, "..", "..", "..");
const STOPS = join(HERE, "fixtures", "stops");
const POLICY_FILE = join(PRIORITY_DEV, "core", "policy_execution", "priority-policy.json");
const INSTRUCTIONS_FILE = join(HERE, "orchestrator_instructions.md");

const NOW = 1_700_000_000_000;
const OWN_REPLY = "Take the session store: it is the default you named.";
const stopFixture = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(STOPS, name), "utf8"));

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "decision-run-log-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

describe("runLog counts the stops of a store", () => {
	const record = (actionHash: string, ruleId: string, followsD1: boolean) => ({ childId: CHILD_ID, actionHash, readingHash: "reading-1", followsD1, ruleId, at: NOW, sentAt: null });

	it("an empty store gives zero for each count", async () => {
		const { harness } = await (await loadStartHost())({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
		open.push(harness);
		expect((await loadRunLog())(storeFile)).toEqual({ closedByOrchestrator: 0, sentToEngineer: 0, followedD1: 0 });
	});

	it("counts sent steers of the orchestrator, attention items open or closed, and sent steers that followed D1", async () => {
		const { harness } = await (await loadStartHost())({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
		open.push(harness);
		const sent = [record("a-d1", "steer-d1-continue", true), record("a-own", "orchestrator-reply", false), record("a-press", "engineer-press", false)];
		for (const r of sent) {
			await writeAuthorizationRecord(harness, r);
			await markSent(harness, r, NOW);
		}
		await writeAuthorizationRecord(harness, record("a-pending", "orchestrator-reply", true));

		const openAttention = await loadOpenAttention();
		const closeAttention = await loadCloseAttention();
		const state = stateOf([steerableReading()]);
		const deps = { harness, state: () => state };
		const asked: GateDecision = { verdict: "ASK", ruleId: "orchestrator-reply", actionHash: "b-open", readingHash: "reading-1" };
		await openAttention(asked, CHILD_ID, deps);
		await openAttention({ ...asked, actionHash: "b-pressed" }, CHILD_ID, deps);
		await closeAttention(harness, "b-pressed");

		expect((await loadRunLog())(storeFile)).toEqual({ closedByOrchestrator: 2, sentToEngineer: 2, followedD1: 1 });
	});
});

/** The orchestrator of the replay: the D1 continue step on the first stop, its own reply on the second. */
function replayPlan(stop: SeenStop, index: number): PlannedCall {
	if (index === 0) return { name: "steer_team_lead", args: { childId: stop.childId, text: "continue", followsD1: true, stepIds: [0], readingHash: stop.readingHash } };
	if (index === 1) return { name: "steer_team_lead", args: { childId: stop.childId, text: OWN_REPLY, followsD1: false, readingHash: stop.readingHash } };
	return undefined;
}

/** Replay the two fixed stops on one host. `gate` replaces the default gate; `first` patches the first stop. */
async function replay(options: { gate?: SteerGateWithPolicy; first?: Record<string, unknown> } = {}) {
	const startOversightHost = (await loadStartOversightHost()) as unknown as StartHostWithGate;
	const model = steeringModel(replayPlan);
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	const output: Record<string, unknown> = { ...stopFixture("continue-step.json"), ...options.first };
	const { port } = fakeProcessPort(files, output);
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
		...(options.gate === undefined ? {} : { gate: options.gate }),
	});
	open.push(host.harness);
	await host.startTeamLead("Fix the reader queue");
	const results = (count: number) =>
		waitUntil(
			() => toolResultTexts(host.harness, host.orchestratorId),
			(texts) => texts.length >= count,
		);

	await fake.stop("m4");
	await results(1);
	files[TEAM_LEAD_FILE] = sessionTextAt([
		messageLine("m5", "m4", "user", "continue"),
		messageLine("m6", "m5", "assistant", [{ type: "text", text: "The tests pass. Which store keeps the marks?" }]),
	]);
	for (const key of Object.keys(output)) delete output[key];
	Object.assign(output, stopFixture("question-needs-human.json"));
	await fake.stop("m6");
	await results(2);
	return { fake, notifications };
}

describe("the fixed stops", () => {
	it("the first stop holds a continue step with no text and score_holds true; the second is a question stop that needs a person", () => {
		const first = stopFixture("continue-step.json");
		const second = stopFixture("question-needs-human.json");
		expect(first).toMatchObject({ score_holds: true, needs_human: false, steps: [{ kind: "continue" }] });
		expect((first.steps as Record<string, unknown>[])[0]).not.toHaveProperty("text");
		expect(second).toMatchObject({ stop_kind: "question", needs_human: true });
	});
});

describe("a replay of the fixed stops with priority-policy.json", () => {
	it("sends the D1 continue step and the orchestrator's own reply through the route", async () => {
		const { fake } = await replay();
		expect(fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([
			{ childId: CHILD_ID, text: "continue" },
			{ childId: CHILD_ID, text: OWN_REPLY },
		]);
	});

	it("writes one authorization record for each steer: followsD1 true by steer-d1-continue, and followsD1 false by orchestrator-reply", async () => {
		await replay();
		expect(authorizationRecordsOf(storeFile)).toEqual([
			expect.objectContaining({ childId: CHILD_ID, followsD1: true, ruleId: "steer-d1-continue", sentAt: NOW }),
			expect.objectContaining({ childId: CHILD_ID, followsD1: false, ruleId: "orchestrator-reply", sentAt: NOW }),
		]);
	});

	it("opens no attention item, and runLog counts two closed stops, none sent to the engineer, and one that followed D1", async () => {
		const { notifications } = await replay();
		expect(notifications.sent).toEqual([]);
		expect((await loadRunLog())(storeFile)).toEqual({ closedByOrchestrator: 2, sentToEngineer: 0, followedD1: 1 });
	});

	it("the D1 continue step needs score_holds: on the same stop with score_holds false it goes to the engineer, and the reply still passes", async () => {
		const { fake, notifications } = await replay({ first: { score_holds: false } });
		expect(fake.steered.map(({ text }) => text)).toEqual([OWN_REPLY]);
		expect(notifications.sent).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK", ruleId: "guard-allow-conditions" })]);
		expect((await loadRunLog())(storeFile)).toEqual({ closedByOrchestrator: 1, sentToEngineer: 1, followedD1: 0 });
	});
});

describe("a replay with a policy file whose orchestrator-reply verdict is ASK", () => {
	async function askGate(): Promise<SteerGateWithPolicy> {
		const policyFromFile = await loadPolicyFromFile();
		const steerGate = (await loadSteerGate()) as SteerGateWithPolicy;
		const file = JSON.parse(readFileSync(POLICY_FILE, "utf8")) as PolicyFile;
		const policy = policyFromFile({ ...file, rules: file.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, verdict: "ASK" } : rule)) });
		return (call, state) => steerGate(call, state, policy);
	}

	it("sends only the D1 continue step; the own reply opens one attention item and reaches no route", async () => {
		const { fake, notifications } = await replay({ gate: await askGate() });
		expect(fake.steered.map(({ text }) => text)).toEqual(["continue"]);
		expect(notifications.sent).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK", ruleId: "orchestrator-reply" })]);
		expect(authorizationRecordsOf(storeFile)).toEqual([expect.objectContaining({ followsD1: true, ruleId: "steer-d1-continue" })]);
	});

	it("runLog counts one closed stop, one sent to the engineer, and one that followed D1", async () => {
		await replay({ gate: await askGate() });
		expect((await loadRunLog())(storeFile)).toEqual({ closedByOrchestrator: 1, sentToEngineer: 1, followedD1: 1 });
	});
});

describe("the decision rules of the orchestrator have one source", () => {
	const markdownFiles = (folder: string): string[] =>
		readdirSync(folder).flatMap((name) => {
			if (name === "node_modules" || name.startsWith(".")) return [];
			const path = join(folder, name);
			return statSync(path).isDirectory() ? markdownFiles(path) : name.endsWith(".md") ? [path] : [];
		});

	it("orchestrator_judgement/orchestrator_instructions.md holds the rules, with the escalation form that the escalation count reads", () => {
		expect(existsSync(INSTRUCTIONS_FILE), "hosts/durable/orchestrator_judgement/orchestrator_instructions.md exists").toBe(true);
		expect(readFileSync(INSTRUCTIONS_FILE, "utf8")).toContain('"Escalate: ask the engineer for');
	});

	it("ORCHESTRATOR_INSTRUCTIONS of the host hold the text of the file", async () => {
		const rules = existsSync(INSTRUCTIONS_FILE) ? readFileSync(INSTRUCTIONS_FILE, "utf8").trim() : "(no file)";
		expect(ORCHESTRATOR_INSTRUCTIONS).toContain(rules);
	});

	it("no other markdown file under priority-dev holds the same rules", () => {
		const rules = existsSync(INSTRUCTIONS_FILE) ? readFileSync(INSTRUCTIONS_FILE, "utf8").trim() : "(no file)";
		const copies = markdownFiles(PRIORITY_DEV).filter((path) => path !== INSTRUCTIONS_FILE && readFileSync(path, "utf8").trim() === rules);
		expect(copies).toEqual([]);
	});
});
