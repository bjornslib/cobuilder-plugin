import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { loadPressItem, PRESS_RULE_ID, pressRequestId } from "../test_support/engineer_press_modules.ts";
import { loadAdmitHostInput, loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort, READ_OUTPUT } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, CONTINUE_TEXT, loadReplyAskGate, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 16, attempt 2: the press of the engineer on an attention item. The live run showed an item that the page could only answer, so nothing
// ever reached the team lead. Each test runs the oversight host of route R2a offline (fake route, fake process port, fake notifier, temp store,
// scripted orchestrator), lets the steer gate open one item, and presses it.

const NOW = 1_700_000_000_000;
const ASKED_TEXT = `${CONTINUE_TEXT} Also run the linter.`;
/** The steer of the live finding: a reply of the orchestrator that the gate denies. */
const RELAYED_TEXT = "Use pytest. Write the test file first.";
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "engineer-press-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

/** An edited continue step: the gate says ASK. */
const askedSteer = (stop: SeenStop): PlannedCall => ({
	name: "steer_team_lead",
	args: { childId: stop.childId, text: ASKED_TEXT, followsD1: true, stepIds: [1], readingHash: stop.readingHash },
});

/**
 * A relayed answer that the gate denies. Since 2026-12-15 (ADR-0054) a reply on a stop that needs the engineer passes by orchestrator-reply,
 * so the scene keeps a DENY with a reply that names an older Reading (stale-reading).
 */
const relayedSteer = (stop: SeenStop): PlannedCall => ({
	name: "steer_team_lead",
	args: { childId: stop.childId, text: RELAYED_TEXT, followsD1: false, readingHash: `${stop.readingHash}-older` },
});

type Item = { childId: string; verdict: string; actionHash: string; readingHash: string; text: string; number: number };

/** One host with one started team lead. Its first stop makes the orchestrator call `plan`, and the call opens one attention item. */
async function openWithItem(plan: (stop: SeenStop) => PlannedCall = askedSteer, readOutput: object = STEERABLE_READ_OUTPUT) {
	const startOversightHost = await loadStartOversightHost();
	const waitingWorkReport = await loadWaitingWorkReport();
	const model = steeringModel((stop, index) => (index === 0 ? plan(stop) : undefined));
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	const output = structuredClone(readOutput) as Record<string, unknown>;
	const { port } = fakeProcessPort(files, output);
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	// The scenes need a blocked reply: the host runs with the rule orchestrator-reply set to ASK (ADR-0054).
	const gate = await loadReplyAskGate();
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier, now: () => NOW, gate });
	open.push(host.harness);
	await host.startTeamLead("Fix the reader queue");
	await fake.stop("m4");
	const report = () => waitingWorkReport(storeFile);
	const items = await waitUntil(
		async () => report().attention as Item[],
		(found) => found.length >= 1,
	);
	expect(items, "the steer gate opened one attention item").toHaveLength(1);
	// The orchestrator answers the blocked tool result before the test presses.
	await waitUntil(
		() => textsOf(host.harness, host.orchestratorId, "assistant"),
		(texts) => texts.some((text) => text.startsWith("Tool result:")),
	);
	return { host, fake, files, output, report, item: items[0] as Item };
}

type Opened = Awaited<ReturnType<typeof openWithItem>>;

/** The inputs of the orchestrator that are not a child reading. */
const otherInputs = (o: Opened) => textsOf(o.host.harness, o.host.orchestratorId, "user").then((texts) => texts.filter((text) => !text.includes("<team-lead-data")));

/** True when the orchestrator already holds the input of `requestId`: a probe with that request id admits nothing. */
async function requestIdTaken(o: Opened, requestId: string): Promise<boolean> {
	const admitHostInput = await loadAdmitHostInput();
	const probe = `probe input ${requestId}`;
	await admitHostInput(o.host.harness, o.host.orchestratorId, probe, requestId);
	await settle(150);
	return !(await otherInputs(o)).includes(probe);
}

describe("pressItem allow", () => {
	it("sends the steer text of the item to its team lead once, and gives sent", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host, o.item.actionHash, "allow")).toBe("sent");
		expect(o.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: ASKED_TEXT }]);
	});

	it("writes an authorization record that names the press, the action hash, and the Reading of the item, and sets sentAt", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		await pressItem(o.host, o.item.actionHash, "allow");
		expect(authorizationRecordsOf(storeFile)).toEqual([
			expect.objectContaining({ childId: CHILD_ID, ruleId: PRESS_RULE_ID, actionHash: o.item.actionHash, readingHash: o.item.readingHash, followsD1: false, sentAt: NOW }),
		]);
	});

	it("closes the item", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		await pressItem(o.host, o.item.actionHash, "allow");
		expect(o.report().attention).toEqual([]);
	});

	it("admits one host input that names the item number, under the request id press:<actionHash>:allow", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		const before = (await otherInputs(o)).length;
		await pressItem(o.host, o.item.actionHash, "allow");
		const inputs = await waitUntil(
			() => otherInputs(o),
			(found) => found.length > before,
		);
		expect(inputs.slice(before)).toEqual([expect.stringContaining(`#${o.item.number}`)]);
		expect(await requestIdTaken(o, pressRequestId(o.item.actionHash, "allow"))).toBe(true);
	});

	it("lets the engineer allow a steer that the gate denied (the live finding), and the route gets it exactly once", async () => {
		const o = await openWithItem(relayedSteer, READ_OUTPUT);
		expect(o.item.verdict).toBe("DENY");
		expect(o.fake.steered).toEqual([]);
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host, o.item.actionHash, "allow")).toBe("sent");
		await settle(200);
		expect(o.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: RELAYED_TEXT }]);
		expect(o.report().attention).toEqual([]);
	});

	it("sends no second steer for a repeat press", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		await pressItem(o.host, o.item.actionHash, "allow");
		const again = await pressItem(o.host, o.item.actionHash, "allow");
		expect(again).not.toBe("sent");
		await settle(200);
		expect(o.fake.steered).toHaveLength(1);
	});

	it("gives stale, sends nothing, and keeps the item open when a newer Reading of the team lead arrived", async () => {
		const o = await openWithItem();
		o.files[TEAM_LEAD_FILE] = sessionTextAt([messageLine("m5", "m4", "assistant", [{ type: "text", text: "The marks now sit in the session store." }])]);
		o.output.leaf_id = "m5";
		await o.fake.stop("m5");
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host, o.item.actionHash, "allow")).toBe("stale");
		expect(o.fake.steered).toEqual([]);
		expect(o.report().attention).toEqual([expect.objectContaining({ actionHash: o.item.actionHash })]);
	});
});

describe("pressItem deny", () => {
	it("sends nothing to the team lead, writes no authorization record, closes the item, and gives denied", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host, o.item.actionHash, "deny")).toBe("denied");
		await settle(200);
		expect(o.fake.steered).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect(o.report().attention).toEqual([]);
	});

	it("admits one host input that names the item number, under the request id press:<actionHash>:deny", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		const before = (await otherInputs(o)).length;
		await pressItem(o.host, o.item.actionHash, "deny");
		const inputs = await waitUntil(
			() => otherInputs(o),
			(found) => found.length > before,
		);
		expect(inputs.slice(before)).toEqual([expect.stringContaining(`#${o.item.number}`)]);
		expect(await requestIdTaken(o, pressRequestId(o.item.actionHash, "deny"))).toBe(true);
	});

	it("leaves nothing to allow afterwards: a later Allow sends nothing", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		await pressItem(o.host, o.item.actionHash, "deny");
		expect(await pressItem(o.host, o.item.actionHash, "allow")).toBe("unknown");
		await settle(200);
		expect(o.fake.steered).toEqual([]);
	});
});

describe("pressItem on an unknown item", () => {
	it("sends nothing, admits nothing, keeps the open item, and gives unknown", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		const before = await otherInputs(o);
		expect(await pressItem(o.host, "action-hash-of-no-item", "allow")).toBe("unknown");
		expect(await pressItem(o.host, "action-hash-of-no-item", "deny")).toBe("unknown");
		await settle(300);
		expect(o.fake.steered).toEqual([]);
		expect(await otherInputs(o)).toEqual(before);
		expect(o.report().attention).toHaveLength(1);
	});
});
