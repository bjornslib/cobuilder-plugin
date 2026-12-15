import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { DECIDE_RULE_ID, type DeciderOutcome, deciderRule, policyWithDecider } from "../test_support/decider_modules.ts";
import { type DeciderStep, type FakeDecider, fakeDecider } from "../test_support/fake_decider.ts";
import { loadPressItem } from "../test_support/engineer_press_modules.ts";
import { loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT, toolResultTexts } from "../test_support/oversight_modules.ts";
import { CORE_POLICY_FILE, editByHand, loadOpenPolicySource } from "../test_support/policy_source_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, REPLY_TEXT, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";

// policy-deciders slice 4, the oversight host with a DECIDE rule in its policy file. The option `decider`, { fetch, env }, is what the live host
// (web_page_host.ts) gives with the real fetch and process.env. The scene is offline except for the fake decider (a real node:http server on port 0):
// a fake route, a fake process port, a fake notifier, a real Durable store, the scripted orchestrator model, and a policy file in a temp folder.

const NOW = 1_700_000_000_000;

let dir: string;
let storeFile: string;
const open: Harness[] = [];
const fakes: FakeDecider[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "oversight-decider-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	for (const fake of fakes.splice(0)) await fake.close();
	await rm(dir, { recursive: true, force: true });
});

const reply = (stop: SeenStop): PlannedCall => ({ name: "steer_team_lead", args: { childId: stop.childId, text: REPLY_TEXT, followsD1: false, readingHash: stop.readingHash } });

async function openHost(...script: DeciderStep[]) {
	const fakeDeciderServer = await fakeDecider(script);
	fakes.push(fakeDeciderServer);
	const policyFile = join(dir, "team.policy.json");
	editByHand(policyFile, policyWithDecider(deciderRule(fakeDeciderServer.url)));
	const openPolicySource = await loadOpenPolicySource();
	const policy = openPolicySource({ file: policyFile, defaultFile: CORE_POLICY_FILE, now: () => NOW, log: () => {} });
	const startOversightHost = await loadStartOversightHost();
	const model = steeringModel((stop, index) => (index === 0 ? reply(stop) : undefined));
	const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, structuredClone(STEERABLE_READ_OUTPUT));
	const route = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: model.models,
		route: route.route,
		ports: port,
		notifier: notifications.notifier,
		now: () => NOW,
		policy,
		decider: { fetch: globalThis.fetch, env: {} },
	} as Parameters<typeof startOversightHost>[0]);
	open.push(host.harness);
	await host.startTeamLead("Fix the reader queue");
	await route.stop("m4");
	await waitUntil(
		() => toolResultTexts(host.harness, host.orchestratorId),
		// Durable writes a placeholder result while the tool still runs; wait for the steer tool's own result.
		(texts) => texts.some((text) => text.startsWith("Steer outcome")),
	);
	const waitingWorkReport = await loadWaitingWorkReport();
	return { host, route, notifications, decider: fakeDeciderServer, report: () => waitingWorkReport(storeFile) };
}

describe("a reply under a DECIDE rule, through the oversight host", () => {
	it("reaches the team lead once when the decider answers ALLOW, and the record names the decider", async () => {
		const o = await openHost({ body: { verdict: "ALLOW" } });
		expect(o.decider.requests).toHaveLength(1);
		expect(o.route.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: REPLY_TEXT }]);
		expect(o.notifications.sent).toEqual([]);
		const records = authorizationRecordsOf(storeFile) as { ruleId: string; sentAt: number | null; decidedBy?: DeciderOutcome }[];
		expect(records).toEqual([expect.objectContaining({ childId: CHILD_ID, ruleId: DECIDE_RULE_ID, sentAt: NOW, decidedBy: expect.objectContaining({ url: o.decider.url, answer: "ALLOW" }) })]);
	});

	it("opens one attention item that names the decider and its answer when the decider answers DENY, and sends nothing", async () => {
		const o = await openHost({ body: { verdict: "DENY" } });
		expect(o.route.steered).toEqual([]);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "DENY", ruleId: DECIDE_RULE_ID })]);
		const items = o.report().attention as { verdict: string; reason?: string }[];
		expect(items).toHaveLength(1);
		expect(items[0]?.reason).toContain(o.decider.url);
		expect(items[0]?.reason).toContain("DENY");
	});

	it("opens an ASK item when the decider fails, and sends nothing", async () => {
		const o = await openHost({ status: 503, body: { verdict: "ALLOW" } });
		expect(o.route.steered).toEqual([]);
		expect(o.decider.requests).toHaveLength(1);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ verdict: "ASK", ruleId: DECIDE_RULE_ID })]);
		expect((o.report().attention as { reason?: string }[])[0]?.reason).toContain(o.decider.url);
	});

	it("the press of the engineer on a denied item sends the steer, and the decider gets no second request", async () => {
		const o = await openHost({ body: { verdict: "DENY" } });
		const item = (o.report().attention as { actionHash: string }[])[0];
		expect(item).toBeDefined();
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host as never, (item as { actionHash: string }).actionHash, "allow")).toBe("sent");
		expect(o.route.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: REPLY_TEXT }]);
		expect(o.decider.requests).toHaveLength(1);
		expect(authorizationRecordsOf(storeFile)).toEqual([expect.objectContaining({ ruleId: "engineer-press", sentAt: NOW })]);
	});
});
