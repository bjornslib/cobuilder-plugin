import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, UsageDoc } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import type { LeadStats, TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { startOversightHost, type OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { messageLine, sessionTextAt } from "../test_support/steer_gate_modules.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { loadServeWebPage, type WebGateway } from "../test_support/web_channel_modules.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";

// ensemble-shapes Slice 5: goal budgets, spend counting with high-water marks, uncounted sources, unknown-price tracking,
// POST /api/cost-target, and webPageState exposure (without stopping/enforcement yet, which is Slice 6).

type RequestHandler = (req: IncomingMessage, res: ServerResponse) => void;

const capturedHandlers = vi.hoisted(() => [] as RequestHandler[]);
vi.mock("node:http", async (importOriginal) => {
	const actual = await importOriginal<typeof import("node:http")>();
	return {
		...actual,
		createServer: ((listener: RequestHandler) => {
			capturedHandlers.push(listener);
			return {
				once: () => {},
				listen: (_port: number, _host: string, cb?: () => void) => cb?.(),
				address: () => ({ port: 62699 }),
				closeAllConnections: () => {},
				close: (cb?: (err?: Error) => void) => cb?.(),
			};
		}) as unknown as typeof actual.createServer,
	};
});

type GoalRef = { orchestratorId: string } | { childId: string };
type Spend = { usd: number; uncounted: string[]; unknownPriceModels: string[] };
type GoalSpendFn = (host: OversightHost, storeFile: string, goal: GoalRef) => Promise<Spend>;
type SaveCostTargetFn = (host: OversightHost, storeFile: string, text: string) => Promise<{ status: number; body: unknown }>;

const loadGoalSpend = () => exportOf<GoalSpendFn>("../cost_target/goal_spend.ts", "goalSpend");
const loadSaveCostTarget = () => exportOf<SaveCostTargetFn>("../cost_target/cost_route.ts", "saveCostTarget");

const TOKEN = "cost-target-token-9f31c8a2";
const NOW = 1_795_000_000_000;

let dir: string;
let storeFile: string;
const hosts: OversightHost[] = [];
const gateways: WebGateway[] = [];

beforeEach(async () => {
	capturedHandlers.length = 0;
	dir = await mkdtemp(join(tmpdir(), "goal-spend-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const host of hosts.splice(0)) await host.harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

function multiLeadRoute(initialFiles: Record<string, string>) {
	let nextIndex = 1;
	let stopHandler: Parameters<TeamLeadRoute["onStop"]>[0] | undefined;
	const statsByLead = new Map<string, LeadStats | null>();
	const steered: { childId: string; text: string }[] = [];
	const route: TeamLeadRoute = {
		async start(_task, options) {
			const childId = `team-lead-${nextIndex++}`;
			const sessionFile = `/tmp/priority-dev/sessions/${childId}.jsonl`;
			initialFiles[sessionFile] = sessionTextAt([
				messageLine("m5", "m4", "assistant", [{ type: "text", text: "Done." }]),
				messageLine("m6", "m5", "assistant", [{ type: "text", text: "Second stop." }]),
				messageLine("m7", "m6", "assistant", [{ type: "text", text: "Third stop." }]),
			]);
			return { childId, sessionFile, ...(options?.model === undefined ? {} : { model: options.model }) };
		},
		onStop(handler) {
			stopHandler = handler;
		},
		async steer(childId, text) {
			steered.push({ childId, text });
			return "queued";
		},
		async restart() {},
		async stats(childId) {
			return statsByLead.get(childId) ?? null;
		},
	};
	return {
		route,
		steered,
		figures(childId: string, stats: LeadStats | null) {
			statsByLead.set(childId, stats);
		},
		async stop(childId: string, leafId = "m5") {
			if (stopHandler === undefined) throw new Error("onStop not registered");
			await stopHandler({ childId, leafId });
		},
	};
}

async function openScene(options: { configFile?: string; fake?: ReturnType<typeof multiLeadRoute>; files?: Record<string, string> } = {}) {
	const files = options.files ?? {};
	const fake = options.fake ?? multiLeadRoute(files);
	const output = { ...structuredClone(STEERABLE_READ_OUTPUT), leaf_id: "m5" };
	const { port } = fakeProcessPort(files, output);
	const notifications = await fakeNotifier(storeFile);
	const model = steeringModel(() => undefined);
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: model.models,
		route: fake.route,
		ports: port,
		notifier: notifications.notifier,
		now: () => NOW,
		...(options.configFile === undefined ? {} : { configFile: options.configFile }),
	});
	hosts.push(host);
	return { host, fake, files, notifications, model };
}

async function closeHost(host: OversightHost): Promise<void> {
	const at = hosts.indexOf(host);
	if (at !== -1) hosts.splice(at, 1);
	await host.harness.close(context);
}

async function recordOrchestratorUsage(host: OversightHost, modelKey: string, totalTokens: number, totalCost: number): Promise<void> {
	await host.harness.commit(async (tx) => {
		const usage = await tx.doc(UsageDoc, Number(host.orchestratorId) as ConversationId);
		usage.models[modelKey] = {
			input: totalTokens,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens,
			cost: { input: totalCost, output: 0, cacheRead: 0, cacheWrite: 0, total: totalCost },
		};
	}, BACKGROUND_CONTEXT);
}

async function invokeGateway(handler: RequestHandler, method: string, url: string, headers: Record<string, string> = {}, body?: string) {
	const req = Readable.from(body === undefined ? [] : [Buffer.from(body)]) as unknown as IncomingMessage & {
		method: string;
		url: string;
		headers: Record<string, string>;
	};
	req.method = method;
	req.url = url;
	req.headers = headers;

	let status = 0;
	let responseHeaders: Record<string, string> = {};
	const chunks: Buffer[] = [];
	const done = Promise.withResolvers<{ status: number; headers: Record<string, string>; text: string; json(): unknown }>();
	const res = {
		headersSent: false,
		writeHead(code: number, hdrs: Record<string, string> = {}) {
			status = code;
			responseHeaders = hdrs;
			res.headersSent = true;
			return res;
		},
		end(chunk?: string | Buffer) {
			if (chunk !== undefined) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
			const text = Buffer.concat(chunks).toString("utf8");
			done.resolve({ status, headers: responseHeaders, text, json: () => JSON.parse(text) });
			return res;
		},
	};
	handler(req, res as unknown as ServerResponse);
	return done.promise;
}

async function openInMemoryGateway(host: OversightHost) {
	const serveWebPage = await loadServeWebPage();
	const before = capturedHandlers.length;
	const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0 });
	gateways.push(gateway);
	const handler = capturedHandlers[before]!;
	const request = (method: string, url: string, body?: unknown, token: string | null = TOKEN) => {
		const headers: Record<string, string> = {
			...(body === undefined ? {} : { "content-type": "application/json" }),
			...(token === null ? {} : { authorization: `Bearer ${token}` }),
		};
		const text = body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body);
		return invokeGateway(handler, method, url, headers, text);
	};
	return { gateway, request };
}

describe("goalSpend", () => {
	it("sums orchestrator UsageDoc cost and stats(childId) cost for every team lead of the goal", async () => {
		const goalSpend = await loadGoalSpend();
		const s = await openScene();
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1500, 0.4);
		const lead1 = await s.host.startTeamLead("Implement parser");
		const lead2 = await s.host.startTeamLead("Implement formatter");
		s.fake.figures(lead1.childId, { percent: 20, window: 200_000, cost: 0.35 });
		s.fake.figures(lead2.childId, { percent: 30, window: 200_000, cost: 0.5 });
		await s.fake.stop(lead1.childId, "m5");
		await s.fake.stop(lead2.childId, "m5");
		await waitUntil(
			() => s.host.teamLeads(),
			(leads) => leads.find((l) => l.childId === lead1.childId)?.figures?.cost === 0.35 && leads.find((l) => l.childId === lead2.childId)?.figures?.cost === 0.5,
		);

		const total = await goalSpend(s.host, storeFile, { orchestratorId: "root" });
		expect(total.usd).toBeCloseTo(1.25, 6);
		expect(total.unknownPriceModels).toEqual([]);

		const singleLead = await goalSpend(s.host, storeFile, { childId: lead1.childId });
		expect(singleLead.usd).toBeCloseTo(0.35, 6);
	});

	it("keeps a high-water mark in priority.lead_max_cost when stats decrease and across host close + reopen", async () => {
		const goalSpend = await loadGoalSpend();
		const files: Record<string, string> = {};
		const fake1 = multiLeadRoute(files);
		const s1 = await openScene({ fake: fake1, files });
		const lead = await s1.host.startTeamLead("Fix reader");
		fake1.figures(lead.childId, { percent: 40, window: 200_000, cost: 1.2 });
		await fake1.stop(lead.childId, "m5");
		await waitUntil(
			() => s1.host.teamLeads(),
			(leads) => leads[0]?.figures?.cost === 1.2,
		);

		expect((await goalSpend(s1.host, storeFile, { orchestratorId: "root" })).usd).toBeCloseTo(1.2, 6);
		const storedMax = liveValues(storeFile, ["priority.lead_max_cost"]).get("priority.lead_max_cost") ?? [];
		expect(storedMax.length, "priority.lead_max_cost must persist the high-water mark").toBeGreaterThan(0);

		// Team lead later reports a lower cost (e.g. session file edited downward).
		fake1.figures(lead.childId, { percent: 10, window: 200_000, cost: 0.2 });
		await fake1.stop(lead.childId, "m6");
		await waitUntil(
			() => s1.host.teamLeads(),
			(leads) => leads[0]?.figures?.cost === 0.2,
		);
		expect((await goalSpend(s1.host, storeFile, { orchestratorId: "root" })).usd).toBeCloseTo(1.2, 6);

		// Close and reopen the host on the same store; lower reported stats cannot reduce spend.
		await closeHost(s1.host);
		const fake2 = multiLeadRoute(files);
		fake2.figures(lead.childId, { percent: 10, window: 200_000, cost: 0.2 });
		const s2 = await openScene({ fake: fake2, files });
		expect((await goalSpend(s2.host, storeFile, { orchestratorId: "root" })).usd).toBeCloseTo(1.2, 6);
		await fake2.stop(lead.childId, "m6");
		await waitUntil(
			() => s2.host.teamLeads(),
			(leads) => leads[0]?.figures?.cost === 0.2,
		);
		expect((await goalSpend(s2.host, storeFile, { orchestratorId: "root" })).usd).toBeCloseTo(1.2, 6);

		// A genuinely higher cost updates the high-water mark upward.
		fake2.figures(lead.childId, { percent: 60, window: 200_000, cost: 2.15 });
		await fake2.stop(lead.childId, "m7");
		await waitUntil(
			() => s2.host.teamLeads(),
			(leads) => leads[0]?.figures?.cost === 2.15,
		);
		expect((await goalSpend(s2.host, storeFile, { orchestratorId: "root" })).usd).toBeCloseTo(2.15, 6);
	});

	it("always lists stop reader, workspace inspector, and policy decider in uncounted", async () => {
		const goalSpend = await loadGoalSpend();
		const s = await openScene();
		const spend = await goalSpend(s.host, storeFile, { orchestratorId: "root" });
		expect(spend.uncounted.some((entry) => /stop\s*reader/i.test(entry))).toBe(true);
		expect(spend.uncounted.some((entry) => /workspace\s*inspector|inspector/i.test(entry))).toBe(true);
		expect(spend.uncounted.some((entry) => /policy\s*decider|decider/i.test(entry))).toBe(true);
	});

	it("tracks models with tokens > 0 and no price in unknownPriceModels without counting them as 0", async () => {
		const goalSpend = await loadGoalSpend();

		// 1. Orchestrator UsageDoc entry with tokens > 0 and cost 0.
		const s1 = await openScene();
		await recordOrchestratorUsage(s1.host, "ollama/qwen-local", 600, 0);
		const orchSpend = await goalSpend(s1.host, storeFile, { orchestratorId: "root" });
		expect(orchSpend.unknownPriceModels).toContain("ollama/qwen-local");

		// 2. Team lead with tokens (percent > 0) and cost: null.
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, "version: 1\nmodels:\n  team_lead: openrouter/unpriced-lead\n");
		const leadStore = join(dir, "lead-unpriced.sqlite");
		const files: Record<string, string> = {};
		const fake = multiLeadRoute(files);
		const { port } = fakeProcessPort(files, { ...structuredClone(STEERABLE_READ_OUTPUT), leaf_id: "m5" });
		const host2 = await startOversightHost({
			storeFile: leadStore,
			model: SCRIPTED_MODEL,
			models: steeringModel(() => undefined).models,
			route: fake.route,
			ports: port,
			notifier: (await fakeNotifier(leadStore)).notifier,
			configFile,
		});
		hosts.push(host2);
		const lead = await host2.startTeamLead("Work on unpriced model");
		fake.figures(lead.childId, { percent: 25, window: 200_000, cost: null });
		await fake.stop(lead.childId, "m5");
		await waitUntil(
			() => host2.teamLeads(),
			(leads) => leads[0]?.figures?.percent === 25,
		);
		const leadSpend = await goalSpend(host2, leadStore, { orchestratorId: "root" });
		expect(leadSpend.unknownPriceModels.length).toBeGreaterThan(0);
		expect(leadSpend.unknownPriceModels.some((entry) => entry.includes("openrouter/unpriced-lead") || entry.includes(lead.childId))).toBe(true);

		// 3. Zero tokens and zero cost does not report unknownPriceModels.
		const zeroStore = join(dir, "zero.sqlite");
		const host3 = await startOversightHost({
			storeFile: zeroStore,
			model: SCRIPTED_MODEL,
			models: steeringModel(() => undefined).models,
			route: multiLeadRoute({}).route,
			ports: fakeProcessPort({}, {}).port,
			notifier: (await fakeNotifier(zeroStore)).notifier,
		});
		hosts.push(host3);
		const zeroSpend = await goalSpend(host3, zeroStore, { orchestratorId: "root" });
		expect(zeroSpend.usd).toBe(0);
		expect(zeroSpend.unknownPriceModels).toEqual([]);
	});
});

describe("saveCostTarget and POST /api/cost-target", () => {
	it("requires the page bearer token (401 without or with wrong token, writing nothing)", async () => {
		const s = await openScene();
		const gw = await openInMemoryGateway(s.host);

		for (const badToken of [null, "wrong-token-00000000", `${TOKEN}x`]) {
			const res = await gw.request("POST", "/api/cost-target", { usd: 12.5 }, badToken);
			expect(res.status).toBe(401);
			expect(liveValues(storeFile, ["priority.cost_targets"]).get("priority.cost_targets") ?? []).toEqual([]);
		}

		const ok = await gw.request("POST", "/api/cost-target", { usd: 12.5 });
		expect(ok.status).toBe(200);
		expect((liveValues(storeFile, ["priority.cost_targets"]).get("priority.cost_targets") ?? []).length).toBeGreaterThan(0);
	});

	it("accepts { usd }, { orchestratorId: 'root', usd }, and { childId, usd }, persists across restart, and clears on { usd: null }", async () => {
		const saveCostTarget = await loadSaveCostTarget();
		const s = await openScene();
		const lead = await s.host.startTeamLead("Task A");

		const res1 = await saveCostTarget(s.host, storeFile, JSON.stringify({ usd: 12.5 }));
		expect(res1.status).toBe(200);
		const state1 = (await webPageState(s.host, storeFile)) as { budget?: number | null; costTarget?: number | null };
		expect(state1.budget ?? state1.costTarget).toBe(12.5);

		const res2 = await saveCostTarget(s.host, storeFile, JSON.stringify({ orchestratorId: "root", usd: 15.25 }));
		expect(res2.status).toBe(200);

		const resLead = await saveCostTarget(s.host, storeFile, JSON.stringify({ childId: lead.childId, usd: 5 }));
		expect(resLead.status).toBe(200);

		// Persists across host restart in priority.cost_targets.
		await closeHost(s.host);
		const s2 = await openScene();
		const stateAfterRestart = (await webPageState(s2.host, storeFile)) as { budget?: number | null; costTarget?: number | null };
		expect(stateAfterRestart.budget ?? stateAfterRestart.costTarget).toBe(15.25);

		// Clearing with { usd: null } removes the budget.
		const cleared = await saveCostTarget(s2.host, storeFile, JSON.stringify({ usd: null }));
		expect(cleared.status).toBe(200);
		const stateCleared = (await webPageState(s2.host, storeFile)) as { budget?: number | null; costTarget?: number | null };
		expect(stateCleared.budget ?? stateCleared.costTarget ?? null).toBeNull();
	});

	it("refuses invalid usd values and unknown fields with 400 and leaves the stored target unchanged", async () => {
		const saveCostTarget = await loadSaveCostTarget();
		const s = await openScene();
		const gw = await openInMemoryGateway(s.host);

		expect((await saveCostTarget(s.host, storeFile, JSON.stringify({ usd: 12.5 }))).status).toBe(200);

		const badBodies = [
			"{}",
			'{"usd":0}',
			'{"usd":-5}',
			'{"usd":-0.01}',
			'{"usd":1e309}',
			'{"usd":-1e309}',
			'{"usd":"12.5"}',
			'{"usd":"NaN"}',
			'{"usd":true}',
			'{"usd":10,"extra":1}',
			"not-json",
			"[12.5]",
		];

		for (const raw of badBodies) {
			const res = await saveCostTarget(s.host, storeFile, raw);
			expect(res.status, `saveCostTarget(${raw})`).toBe(400);
			const gwRes = await gw.request("POST", "/api/cost-target", raw);
			expect(gwRes.status, `gateway POST /api/cost-target(${raw})`).toBe(400);
		}

		const state = (await webPageState(s.host, storeFile)) as { budget?: number | null; costTarget?: number | null };
		expect(state.budget ?? state.costTarget).toBe(12.5);
	});

	it("refuses unknown childId and unknown orchestratorId with 400 or 404, returning an error and writing nothing to priority.cost_targets", async () => {
		const saveCostTarget = await loadSaveCostTarget();
		const s = await openScene();
		const gw = await openInMemoryGateway(s.host);
		const lead = await s.host.startTeamLead("Existing lead");

		const badPayloads = [
			{ childId: "lead-does-not-exist", usd: 10 },
			{ orchestratorId: "orch-does-not-exist", usd: 10 },
		];

		for (const payload of badPayloads) {
			const raw = JSON.stringify(payload);
			const res = await saveCostTarget(s.host, storeFile, raw);
			expect([400, 404], `saveCostTarget(${raw})`).toContain(res.status);
			const body = res.body as { error?: unknown } | null;
			expect(typeof body?.error, `saveCostTarget(${raw}) error`).toBe("string");
			expect((body?.error as string).trim().length, `saveCostTarget(${raw}) non-empty error`).toBeGreaterThan(0);

			const gwRes = await gw.request("POST", "/api/cost-target", payload);
			expect([400, 404], `gateway POST /api/cost-target(${raw})`).toContain(gwRes.status);
			const gwBody = gwRes.json() as { error?: unknown } | null;
			expect(typeof gwBody?.error, `gateway POST /api/cost-target(${raw}) error`).toBe("string");
			expect((gwBody?.error as string).trim().length, `gateway POST /api/cost-target(${raw}) non-empty error`).toBeGreaterThan(0);

			expect(liveValues(storeFile, ["priority.cost_targets"]).get("priority.cost_targets") ?? []).toEqual([]);
		}

		// Valid targets ("root" and an existing recorded team lead childId) still succeed.
		const validRoot = await saveCostTarget(s.host, storeFile, JSON.stringify({ orchestratorId: "root", usd: 12.5 }));
		expect(validRoot.status).toBe(200);
		const validLead = await gw.request("POST", "/api/cost-target", { childId: lead.childId, usd: 5 });
		expect(validLead.status).toBe(200);
		expect((liveValues(storeFile, ["priority.cost_targets"]).get("priority.cost_targets") ?? []).length).toBeGreaterThan(0);
	});

	it("exposes no orchestrator tool for setting or clearing a cost target", async () => {
		const s = await openScene();
		await admitHostInput(s.host.harness, s.host.orchestratorId, "Check status.", "req-tools-1", ENGINEER_ENTRY);
		await waitUntil(
			() => s.model.calls,
			(calls) => calls.length > 0,
		);
		const toolNames = s.model.calls.flatMap((call) => call.toolNames);
		expect(toolNames.length).toBeGreaterThan(0);
		expect(toolNames.filter((name) => /cost|budget|target/i.test(name))).toEqual([]);
	});
});

describe("webPageState and Slice 5 non-enforcing behavior", () => {
	it("exposes budget, spend, uncounted, and unknownPriceModels via webPageState and GET /api/state", async () => {
		const s = await openScene();
		const gw = await openInMemoryGateway(s.host);
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 0.45);
		await recordOrchestratorUsage(s.host, "ollama/unpriced", 200, 0);
		const lead = await s.host.startTeamLead("Fix bugs");
		s.fake.figures(lead.childId, { percent: 15, window: 200_000, cost: 0.4 });
		await s.fake.stop(lead.childId, "m5");
		await waitUntil(
			() => s.host.teamLeads(),
			(leads) => leads[0]?.figures?.cost === 0.4,
		);
		await gw.request("POST", "/api/cost-target", { usd: 10 });

		const res = await gw.request("GET", "/api/state");
		expect(res.status).toBe(200);
		const state = res.json() as {
			budget?: number | null;
			costTarget?: number | null;
			spend?: number;
			uncounted?: string[];
			unknownPriceModels?: string[];
		};
		expect(state.budget ?? state.costTarget).toBe(10);
		expect(state.spend).toBeCloseTo(0.85, 6);
		expect(Array.isArray(state.uncounted)).toBe(true);
		expect(state.uncounted?.some((entry) => /stop\s*reader/i.test(entry))).toBe(true);
		expect(state.uncounted?.some((entry) => /workspace\s*inspector|inspector/i.test(entry))).toBe(true);
		expect(state.uncounted?.some((entry) => /policy\s*decider|decider/i.test(entry))).toBe(true);
		expect(state.unknownPriceModels).toContain("ollama/unpriced");
	});

	it("does not enforce or stop turns when spend exceeds budget in Slice 5", async () => {
		const s = await openScene();
		const gw = await openInMemoryGateway(s.host);
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 2000, 2.5);
		expect((await gw.request("POST", "/api/cost-target", { usd: 1.0 })).status).toBe(200);

		await admitHostInput(s.host.harness, s.host.orchestratorId, "Continue working.", "req-slice5-over-budget", ENGINEER_ENTRY);
		await waitUntil(
			() => textsOf(s.host.harness, s.host.orchestratorId, "assistant"),
			(replies) => replies.some((text) => text.includes("Heard")),
		);
		const state = (await webPageState(s.host, storeFile)) as { attention: { kind?: string }[] };
		expect(state.attention.filter((item) => item.kind === "cost-target")).toEqual([]);
	});
});
