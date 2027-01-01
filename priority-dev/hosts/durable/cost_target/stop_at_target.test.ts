import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, UsageDoc } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listClosedItems } from "../attention_notification/closed_item.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { CONTINUE_TEXT as RECOVERY_CONTINUE_TEXT } from "../provider_recovery/provider_recovery.ts";
import { createRedactor } from "../secret_sharing/secret_redaction.ts";
import { type LeadStats, NoRestartError, type TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import { leadAddresses } from "../team_lead_board/seat.ts";
import { startOversightHost, type OversightHost, type OversightHostOptions } from "../team_lead_oversight/oversight_host.ts";
import { serveTelegram, type TelegramGateway } from "../engineer_channels/telegram_gateway.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { ALLOW_ALL_GATE, CONTINUE_TEXT, loadReplyAskGate, messageLine, sessionTextAt } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { fakeTelegramApi, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { loadServeWebPage, type WebGateway } from "../test_support/web_channel_modules.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";
import { costTargetOf, type GoalRef, recordLeadMaxCost, setCostTarget, spendAllowed } from "./goal_spend.ts";

// ensemble-shapes Slice 6: A goal stops at its budget.
// Covers: spendAllowed & unpriced tokens, enforceGoalBudget, blocking every execution path
// (including S1 provider_recovery), engineer message refusal, Raise & Clear with exact fixed host
// input and no grants, Stop press (noRestart + withdrawn items), restart survival, and target isolation.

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
				address: () => ({ port: 62698 }),
				closeAllConnections: () => {},
				close: (cb?: (err?: Error) => void) => cb?.(),
			};
		}) as unknown as typeof actual.createServer,
	};
});

type StopAtTargetMod = {
	enforceGoalBudget: (host: OversightHost, goal: GoalRef, options?: { abortTurn?: boolean }) => Promise<"ok" | "stopped">;
	handleCostTargetPress: (host: OversightHost, itemActionHash: string, decision: "raise" | "stop", newUsd?: number | null) => Promise<void>;
};

async function loadStopAtTarget(): Promise<StopAtTargetMod> {
	const mod = (await import("./stop_at_target.ts").catch(() => null)) as Partial<StopAtTargetMod> | null;
	expect(mod, "cost_target/stop_at_target.ts must exist").not.toBeNull();
	expect(typeof mod!.enforceGoalBudget, "stop_at_target.ts must export enforceGoalBudget").toBe("function");
	expect(typeof mod!.handleCostTargetPress, "stop_at_target.ts must export handleCostTargetPress").toBe("function");
	return mod as StopAtTargetMod;
}

const TOKEN = "stop-at-target-token-4b72e91c";
const NOW = 1_796_000_000_000;
const ROOT_CHANGED_INPUT = "Your cost target changed. Check each team lead.";
const leadChangedInput = (childId: string) => `The cost target of team lead ${childId} changed. Check it.`;

const READ_DONE = {
	session_id: "lead-session",
	leaf_id: "m5",
	brief: "done",
	status: "done",
	needs_human: false,
	priority: "P2",
	score_holds: true,
	abstain: null,
	steps: [
		{ kind: "reply", text: "Completed." },
		{ kind: "continue", text: CONTINUE_TEXT },
	],
};

let dir: string;
let storeFile: string;
const hosts: OversightHost[] = [];
const gateways: WebGateway[] = [];
const telegramGateways: TelegramGateway[] = [];

beforeEach(async () => {
	capturedHandlers.length = 0;
	dir = await mkdtemp(join(tmpdir(), "stop-at-target-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const tg of telegramGateways.splice(0)) await tg.close();
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const host of hosts.splice(0)) await host.harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

function createTestClock(start = NOW) {
	let time = start;
	let nextId = 0;
	const timers = new Map<number, { due: number; run: () => unknown }>();
	return {
		now: () => time,
		setTimer(run: () => unknown, ms: number): () => void {
			const id = nextId++;
			timers.set(id, { due: time + Math.max(0, ms), run });
			return () => void timers.delete(id);
		},
		advance(ms: number) {
			const end = time + ms;
			for (;;) {
				const next = [...timers].filter(([, t]) => t.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
				if (next === undefined) break;
				timers.delete(next[0]);
				time = Math.max(time, next[1].due);
				void next[1].run();
			}
			time = end;
		},
	};
}

function controllableRoute(initialFiles: Record<string, string>) {
	let nextIndex = 1;
	let stopHandler: Parameters<TeamLeadRoute["onStop"]>[0] | undefined;
	let board: TeamLeadBoard | undefined;
	const statsByLead = new Map<string, LeadStats | null>();
	const runningByLead = new Map<string, boolean>();
	const started: { childId: string; task: string; secrets?: string[] }[] = [];
	const steered: { childId: string; text: string }[] = [];
	const restarted: { childId: string; model?: string }[] = [];
	const stopped: string[] = [];

	const route: TeamLeadRoute & { stop(childId: string): Promise<void> } = {
		async start(task, options) {
			const childId = `team-lead-${nextIndex++}`;
			const sessionFile = `/tmp/priority-dev/stop-at-target/${childId}.jsonl`;
			initialFiles[sessionFile] = sessionTextAt([
				messageLine("m5", "m4", "assistant", [{ type: "text", text: "Step one done." }]),
				messageLine("m6", "m5", "assistant", [{ type: "text", text: "Step two done." }]),
				messageLine("m7", "m6", "assistant", [{ type: "text", text: "Step three done." }]),
			]);
			started.push({ childId, task, ...(options?.secrets === undefined ? {} : { secrets: options.secrets }) });
			runningByLead.set(childId, true);
			return { childId, sessionFile, ...(options?.model === undefined ? {} : { model: options.model }) };
		},
		onStop(handler) {
			stopHandler = handler;
		},
		async steer(childId, text) {
			steered.push({ childId, text });
			return "queued";
		},
		async restart(childId, model) {
			restarted.push({ childId, ...(model === undefined ? {} : { model }) });
			runningByLead.set(childId, true);
		},
		async stop(childId) {
			stopped.push(childId);
			runningByLead.set(childId, false);
		},
		async adopt(record) {
			runningByLead.set(record.childId, false);
		},
		running(childId) {
			return runningByLead.get(childId) ?? false;
		},
		async stats(childId) {
			return statsByLead.get(childId) ?? null;
		},
		onBoard(b) {
			board = b;
		},
	};

	return {
		route,
		started,
		steered,
		restarted,
		stopped,
		setRunning(childId: string, value: boolean) {
			runningByLead.set(childId, value);
		},
		figures(childId: string, stats: LeadStats | null) {
			statsByLead.set(childId, stats);
		},
		async deliverStop(childId: string, leafId = "m5") {
			if (stopHandler === undefined) throw new Error("onStop not registered");
			await stopHandler({ childId, leafId });
		},
		async postOnBoard(childId: string, text: string, notify: string[] = ["/root"]) {
			if (board === undefined) throw new Error("onBoard not registered");
			return board.call(childId, { action: "post", new_channel_name: "updates", text, agents_to_notify: notify });
		},
	};
}

async function openScene(
	options: {
		files?: Record<string, string>;
		fake?: ReturnType<typeof controllableRoute>;
		models?: OversightHostOptions["models"];
		gate?: OversightHostOptions["gate"];
		configFile?: string;
		secrets?: OversightHostOptions["secrets"];
		ports?: OversightHostOptions["ports"];
		recoveryTimer?: OversightHostOptions["recoveryTimer"];
		wake?: OversightHostOptions["wake"];
		now?: () => number;
	} = {},
) {
	const files = options.files ?? {};
	const fake = options.fake ?? controllableRoute(files);
	const output = structuredClone(READ_DONE);
	const { port } = fakeProcessPort(files, output);
	const notifications = await fakeNotifier(storeFile);
	const defaultModel = steeringModel(() => undefined);
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: options.models ?? defaultModel.models,
		route: fake.route,
		ports: options.ports ?? port,
		notifier: notifications.notifier,
		now: options.now ?? (() => NOW),
		...(options.gate === undefined ? {} : { gate: options.gate }),
		...(options.configFile === undefined ? {} : { configFile: options.configFile }),
		...(options.secrets === undefined ? {} : { secrets: options.secrets }),
		...(options.recoveryTimer === undefined ? {} : { recoveryTimer: options.recoveryTimer }),
		...(options.wake === undefined ? {} : { wake: options.wake }),
	});
	hosts.push(host);
	return { host, fake, files, notifications, defaultModel };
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

const pause = (ms = 100) => new Promise((resolve) => setTimeout(resolve, ms));

describe("spendAllowed and unpriced tokens", () => {
	it("returns true and runs on with no budget even when spend > 0 and unknownPriceModels exist", async () => {
		const { enforceGoalBudget } = await loadStopAtTarget();
		const s = await openScene({ gate: ALLOW_ALL_GATE });
		const gw = await openInMemoryGateway(s.host);
		const lead = await s.host.startTeamLead("No-budget lead");
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 1.5);
		await recordOrchestratorUsage(s.host, "ollama/qwen-local", 500, 0);
		await recordLeadMaxCost(s.host.harness, lead.childId, 0.8);

		expect(await spendAllowed(s.host, { orchestratorId: "root" })).toBe(true);
		expect(await spendAllowed(s.host, { childId: lead.childId })).toBe(true);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("ok");

		const res = await gw.request("POST", "/api/answer", { text: "Keep going without a budget.", requestId: "no-budget-1" });
		expect(res.status).toBe(200);
		await waitUntil(
			() => textsOf(s.host.harness, s.host.orchestratorId, "assistant"),
			(replies) => replies.some((text) => text.includes("Heard")),
		);
		const state = await webPageState(s.host, storeFile);
		expect(state.attention.filter((item) => item.kind === "cost-target")).toEqual([]);
	});

	it("returns false and stops the goal when usd >= budget or when a budgeted goal has unknownPriceModels", async () => {
		const { enforceGoalBudget } = await loadStopAtTarget();
		const s = await openScene();
		const lead = await s.host.startTeamLead("Budgeted lead");
		await setCostTarget(s.host.harness, { orchestratorId: "root" }, 1.0);

		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 500, 0.5);
		expect(await spendAllowed(s.host, { orchestratorId: "root" })).toBe(true);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("ok");

		// Reach exact budget ($1.00 >= $1.00).
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 1.0);
		expect(await spendAllowed(s.host, { orchestratorId: "root" })).toBe(false);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");
		expect(s.fake.stopped).toContain(lead.childId);

		// Separate host: budgeted goal with unpriced tokens ($0.00 < $10.00, unknownPriceModels non-empty) must also stop.
		const dir2 = await mkdtemp(join(tmpdir(), "stop-unpriced-"));
		const store2 = join(dir2, "store.sqlite");
		try {
			const files2: Record<string, string> = {};
			const fake2 = controllableRoute(files2);
			const host2 = await startOversightHost({
				storeFile: store2,
				model: SCRIPTED_MODEL,
				models: steeringModel(() => undefined).models,
				route: fake2.route,
				ports: fakeProcessPort(files2, structuredClone(READ_DONE)).port,
				notifier: (await fakeNotifier(store2)).notifier,
				now: () => NOW,
			});
			hosts.push(host2);
			const lead2 = await host2.startTeamLead("Unpriced budgeted lead");
			await setCostTarget(host2.harness, { orchestratorId: "root" }, 10.0);
			await recordOrchestratorUsage(host2, "ollama/unpriced-local", 250, 0);

			expect(await spendAllowed(host2, { orchestratorId: "root" })).toBe(false);
			expect(await enforceGoalBudget(host2, { orchestratorId: "root" })).toBe("stopped");
			expect(fake2.stopped).toContain(lead2.childId);
			const state2 = await webPageState(host2, store2);
			expect(state2.attention.filter((item) => item.kind === "cost-target")).toHaveLength(1);
		} finally {
			await rm(dir2, { recursive: true, force: true });
		}
	});

	it("names the missing-price model in the cost-target item reason when stopped for unpriced tokens", async () => {
		const { enforceGoalBudget } = await loadStopAtTarget();
		const s = await openScene();
		await setCostTarget(s.host.harness, { orchestratorId: "root" }, 10.0);
		await recordOrchestratorUsage(s.host, "ollama/unpriced", 250, 0);

		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");
		const state = await webPageState(s.host, storeFile);
		const costItem = state.attention.find((item) => item.kind === "cost-target");
		expect(costItem).toBeDefined();
		expect(costItem!.reason).toContain("ollama/unpriced");
	});
});

describe("enforceGoalBudget stop behavior", () => {
	it("aborts running orchestrator turn, stops every team lead via route.stop(childId), cancels active providerRecovery timers, and opens one idempotent cost-target item", async () => {
		const { enforceGoalBudget } = await loadStopAtTarget();
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, "version: 1\nmodels:\n  team_lead: nvidia/nemotron\n  team_lead_fallbacks:\n    - openrouter/deepseek\n");

		const files: Record<string, string> = {};
		const fake = controllableRoute(files);
		const gated = gatedModel();
		const activeTimers: { ms: number; run: () => unknown; cancelled: boolean }[] = [];
		const s = await openScene({
			files,
			fake,
			configFile,
			models: gated.models,
			recoveryTimer: (run, ms) => {
				const timer = { ms, run, cancelled: false };
				activeTimers.push(timer);
				return () => {
					timer.cancelled = true;
				};
			},
		});

		const lead1 = await s.host.startTeamLead("Lead one");
		const lead2 = await s.host.startTeamLead("Lead two");

		// Arm a real S1 providerRecovery timer on lead1 before budget is hit.
		files[`/tmp/priority-dev/stop-at-target/${lead1.childId}.jsonl`] = `${JSON.stringify({ type: "session", version: 3, id: "s1", cwd: "/work" })}\n${JSON.stringify({ type: "message", id: "m-err", timestamp: new Date().toISOString(), message: { role: "assistant", content: [], stopReason: "error", errorMessage: '429 {"title":"Too Many Requests"}' } })}\n`;
		await fake.deliverStop(lead1.childId, "m-err");
		await waitUntil(
			async () => activeTimers.filter((t) => !t.cancelled).length,
			(count) => count === 1,
			5000,
		);

		// Start a running orchestrator turn and hold it open.
		gated.hold();
		await admitHostInput(s.host.harness, s.host.orchestratorId, "Long running turn.", "req-abort-1", ENGINEER_ENTRY);
		await waitUntil(
			async () => gated.requests.length,
			(count) => count === 1,
			5000,
		);
		expect(await isIdle(s.host.harness, s.host.orchestratorId)).toBe(false);

		// Exceed budget and enforce.
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		await setCostTarget(s.host.harness, { orchestratorId: "root" }, 1.0);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");

		// 1. Orchestrator turn aborted without releasing gated model.
		const becameIdle = await waitUntil(() => isIdle(s.host.harness, s.host.orchestratorId), Boolean, 5000);
		expect(becameIdle).toBe(true);
		gated.release();

		// 2. Every team lead stopped via route.stop(childId), without setting noRestart.
		expect(fake.stopped).toContain(lead1.childId);
		expect(fake.stopped).toContain(lead2.childId);
		const storedRecords = (liveValues(storeFile, ["priority.team_lead_records"]).get("priority.team_lead_records") ?? []) as { leads?: Record<string, { noRestart?: string }> }[];
		for (const doc of storedRecords) {
			for (const id of [lead1.childId, lead2.childId]) {
				expect(doc.leads?.[id]?.noRestart).toBeUndefined();
			}
		}

		// 3. Active providerRecovery timer cancelled.
		expect(activeTimers.some((t) => !t.cancelled)).toBe(false);

		// 4. Exactly one cost-target attention item opened; calling enforceGoalBudget again is idempotent.
		const state1 = await webPageState(s.host, storeFile);
		const costItems1 = state1.attention.filter((item) => item.kind === "cost-target");
		expect(costItems1).toHaveLength(1);
		expect(s.notifications.sent.filter((item) => item.kind === "cost-target")).toHaveLength(1);

		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");
		const state2 = await webPageState(s.host, storeFile);
		expect(state2.attention.filter((item) => item.kind === "cost-target")).toHaveLength(1);
	});
});

describe("blocking every execution path at/over budget", () => {
	it("blocks start_team_lead, steer_team_lead, restart_team_lead, deliver_stop, board_wake, and engineer Allow press", async () => {
		const files: Record<string, string> = {};
		const fake = controllableRoute(files);
		const clock = createTestClock();
		const gated = gatedModel();
		const askGate = await loadReplyAskGate();
		const s = await openScene({
			files,
			fake,
			models: gated.models,
			gate: askGate,
			wake: { setTimer: clock.setTimer },
			now: clock.now,
		});
		const gw = await openInMemoryGateway(s.host);

		// Start lead1 under normal conditions and create a held steer attention item for Allow press test.
		const lead1 = await s.host.startTeamLead("Initial task");
		gated.callNext("steer_team_lead", { childId: lead1.childId, text: `${CONTINUE_TEXT} Check lint.` });
		await fake.deliverStop(lead1.childId, "m5");
		const heldItems = await waitUntil(
			async () => (await webPageState(s.host, storeFile)).attention,
			(items) => items.length >= 1,
		);
		const heldSteerItem = heldItems[0]!;
		await waitUntil(() => isIdle(s.host.harness, s.host.orchestratorId), Boolean);
		fake.setRunning(lead1.childId, false);
		const startsBefore = fake.started.length;
		const steersBefore = fake.steered.length;
		const restartsBefore = fake.restarted.length;

		// Hold an active orchestrator turn so we can invoke tools right as budget is exceeded.
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		const testToolBlocked = async (toolName: "start_team_lead" | "steer_team_lead" | "restart_team_lead", args: Record<string, unknown>, reqId: string) => {
			await setCostTarget(s.host.harness, { orchestratorId: "root" }, null);
			gated.hold();
			await admitHostInput(s.host.harness, s.host.orchestratorId, `Run ${toolName}`, reqId, ENGINEER_ENTRY);
			await waitUntil(async () => gated.requests.length, (n) => n > 0);
			await setCostTarget(s.host.harness, { orchestratorId: "root" }, 1.0);
			gated.callNext(toolName, args);
			gated.release();
			await waitUntil(() => isIdle(s.host.harness, s.host.orchestratorId), Boolean);
		};

		await testToolBlocked("start_team_lead", { task: "Should be blocked by budget" }, "req-block-start");
		expect(fake.started, "start_team_lead must not start a lead at budget").toHaveLength(startsBefore);

		await testToolBlocked("steer_team_lead", { childId: lead1.childId, text: CONTINUE_TEXT }, "req-block-steer");
		expect(fake.steered, "steer_team_lead must not steer a lead at budget").toHaveLength(steersBefore);

		await testToolBlocked("restart_team_lead", { childId: lead1.childId }, "req-block-restart");
		expect(fake.restarted, "restart_team_lead must not restart a lead at budget").toHaveLength(restartsBefore);

		// Now enforce budget stop via POST /api/cost-target so cost-target item is open and host is stopped.
		const ctRes = await gw.request("POST", "/api/cost-target", { usd: 1.0 });
		expect(ctRes.status).toBe(200);
		await waitUntil(
			async () => (await webPageState(s.host, storeFile)).attention.filter((i) => i.kind === "cost-target"),
			(items) => items.length === 1,
		);

		// 4. Engineer Allow press on the held steer item must not send steer or restart lead.
		const pressOutcome = await pressItem(s.host, heldSteerItem.actionHash, "allow");
		expect(pressOutcome).not.toBe("sent");
		const gatewayPress = await gw.request("POST", "/api/item", { actionHash: heldSteerItem.actionHash, decision: "allow" });
		expect(gatewayPress.json()).not.toMatchObject({ outcome: "sent" });
		expect(fake.steered).toHaveLength(steersBefore);
		expect(fake.restarted).toHaveLength(restartsBefore);

		// 5. deliver_stop must not admit a stop input or start an orchestrator turn.
		const inputsBeforeStop = (await textsOf(s.host.harness, s.host.orchestratorId, "user")).length;
		await fake.deliverStop(lead1.childId, "m6");
		await pause(100);
		const inputsAfterStop = await textsOf(s.host.harness, s.host.orchestratorId, "user");
		expect(inputsAfterStop.slice(inputsBeforeStop).filter((t) => t.includes("m6"))).toEqual([]);

		// 6. board_wake must not wake the orchestrator or steer a lead at budget.
		await fake.postOnBoard(lead1.childId, "Blocked wake post", ["/root"]);
		clock.advance(10_000);
		await pause(100);
		const inputsAfterWake = await textsOf(s.host.harness, s.host.orchestratorId, "user");
		expect(inputsAfterWake.filter((t) => t.includes("Blocked wake post"))).toEqual([]);
	});

	it("S1 provider_recovery: failed() arms no timer and due attempt() does not restart or steer when goal is at budget", async () => {
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, "version: 1\nmodels:\n  team_lead: nvidia/nemotron\n  team_lead_fallbacks:\n    - openrouter/deepseek\n");

		// Part A: failed() arms no timer when goal is already at/over budget.
		const filesA: Record<string, string> = {};
		const fakeA = controllableRoute(filesA);
		const timersA: { ms: number; run: () => unknown; cancelled: boolean }[] = [];
		const sA = await openScene({
			files: filesA,
			fake: fakeA,
			configFile,
			recoveryTimer: (run, ms) => {
				const timer = { ms, run, cancelled: false };
				timersA.push(timer);
				return () => {
					timer.cancelled = true;
				};
			},
		});
		const leadA = await sA.host.startTeamLead("Lead over budget");
		await recordOrchestratorUsage(sA.host, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		await setCostTarget(sA.host.harness, { orchestratorId: "root" }, 1.0);
		filesA[`/tmp/priority-dev/stop-at-target/${leadA.childId}.jsonl`] = `${JSON.stringify({ type: "session", version: 3, id: "sa", cwd: "/work" })}\n${JSON.stringify({ type: "message", id: "m-err-a", timestamp: new Date().toISOString(), message: { role: "assistant", content: [], stopReason: "error", errorMessage: '429 {"title":"Too Many Requests"}' } })}\n`;
		await fakeA.deliverStop(leadA.childId, "m-err-a");
		await pause(100);
		expect(timersA.filter((t) => !t.cancelled), "failed() must arm no recovery timer at budget").toEqual([]);
		expect(fakeA.restarted).toEqual([]);
		expect(fakeA.steered).toEqual([]);

		// Part B: timer armed while under budget, then budget exceeded before timer fires -> due attempt() does not restart or steer.
		const storeB = join(dir, "store-b.sqlite");
		const filesB: Record<string, string> = {};
		const fakeB = controllableRoute(filesB);
		const timersB: { ms: number; run: () => unknown; cancelled: boolean }[] = [];
		const hostB = await startOversightHost({
			storeFile: storeB,
			model: SCRIPTED_MODEL,
			models: steeringModel(() => undefined).models,
			route: fakeB.route,
			ports: fakeProcessPort(filesB, structuredClone(READ_DONE)).port,
			notifier: (await fakeNotifier(storeB)).notifier,
			configFile,
			now: () => NOW,
			recoveryTimer: (run, ms) => {
				const timer = { ms, run, cancelled: false };
				timersB.push(timer);
				return () => {
					timer.cancelled = true;
				};
			},
		});
		hosts.push(hostB);
		const leadB = await hostB.startTeamLead("Lead hits budget before timer fires");
		filesB[`/tmp/priority-dev/stop-at-target/${leadB.childId}.jsonl`] = `${JSON.stringify({ type: "session", version: 3, id: "sb", cwd: "/work" })}\n${JSON.stringify({ type: "message", id: "m-err-b", timestamp: new Date().toISOString(), message: { role: "assistant", content: [], stopReason: "error", errorMessage: '429 {"title":"Too Many Requests"}' } })}\n`;
		await fakeB.deliverStop(leadB.childId, "m-err-b");
		await waitUntil(
			async () => timersB.filter((t) => !t.cancelled).length,
			(count) => count === 1,
			5000,
		);

		// Cross budget before the armed recovery timer executes.
		await recordOrchestratorUsage(hostB, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		await setCostTarget(hostB.harness, { orchestratorId: "root" }, 1.0);
		fakeB.setRunning(leadB.childId, false);
		await timersB[0]!.run();
		expect(fakeB.restarted, "due recovery attempt() must not restart a lead at budget").toEqual([]);
		expect(fakeB.steered.filter((entry) => entry.text.includes(RECOVERY_CONTINUE_TEXT)), "due recovery attempt() must not steer a lead at budget").toEqual([]);
	});

	it("refuses engineer messages via POST /api/answer with budget reason until raised or cleared", async () => {
		const { enforceGoalBudget, handleCostTargetPress } = await loadStopAtTarget();
		const s = await openScene();
		const gw = await openInMemoryGateway(s.host);
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		await setCostTarget(s.host.harness, { orchestratorId: "root" }, 1.0);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");

		const refused = await gw.request("POST", "/api/answer", { text: "Please keep going", requestId: "eng-refused-1" });
		expect(refused.status).toBeGreaterThanOrEqual(400);
		const refusedBody = refused.json() as { error?: string };
		expect(typeof refusedBody.error).toBe("string");
		expect(refusedBody.error).toMatch(/budget|cost target/i);
		expect((await textsOf(s.host.harness, s.host.orchestratorId, "user")).some((t) => t.includes("Please keep going"))).toBe(false);

		const costItem = (await webPageState(s.host, storeFile)).attention.find((i) => i.kind === "cost-target")!;
		await handleCostTargetPress(s.host, costItem.actionHash, "raise", 5.0);

		const accepted = await gw.request("POST", "/api/answer", { text: "Now continue", requestId: "eng-accepted-1" });
		expect(accepted.status).toBe(200);
		await waitUntil(
			() => textsOf(s.host.harness, s.host.orchestratorId, "user"),
			(texts) => texts.some((t) => t.includes("Now continue")),
		);
	});

	it("refuses engineer Telegram messages when the root goal is stopped at budget without admitting to the orchestrator", async () => {
		const { enforceGoalBudget, handleCostTargetPress } = await loadStopAtTarget();
		const s = await openScene();
		const tg = fakeTelegramApi();
		const gateway = await serveTelegram({ host: s.host, api: tg.api, allow: new Set([4242]) });
		telegramGateways.push(gateway);

		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		await setCostTarget(s.host.harness, { orchestratorId: "root" }, 1.0);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");

		tg.push(textUpdate(8001, 4242, "Continue via Telegram", 4242));
		await waitUntil(
			async () => tg.sent,
			(sent) => sent.some((m) => m.chat_id === 4242),
			5000,
		);
		await pause(150);

		const inputs = await textsOf(s.host.harness, s.host.orchestratorId, "user");
		expect(inputs.some((t) => t.includes("Continue via Telegram"))).toBe(false);
		const replies = tg.sent.filter((m) => m.chat_id === 4242);
		expect(replies.some((m) => /budget|cost target/i.test(m.text))).toBe(true);
		expect(replies.some((m) => m.text.includes("Heard"))).toBe(false);

		const costItem = (await webPageState(s.host, storeFile)).attention.find((i) => i.kind === "cost-target")!;
		await handleCostTargetPress(s.host, costItem.actionHash, "raise", 5.0);

		tg.push(textUpdate(8002, 4242, "Resumed via Telegram", 4242));
		await waitUntil(
			() => textsOf(s.host.harness, s.host.orchestratorId, "user"),
			(texts) => texts.some((t) => t.includes("Resumed via Telegram")),
		);
	});

	it("blocks a board steer to a lead whose goal is at budget while allowing unbudgeted leads", async () => {
		const { enforceGoalBudget } = await loadStopAtTarget();
		const files: Record<string, string> = {};
		const fake = controllableRoute(files);
		const clock = createTestClock();
		const s = await openScene({
			files,
			fake,
			wake: { setTimer: clock.setTimer },
			now: clock.now,
		});

		const sender = await s.host.startTeamLead("Sender lead");
		const budgeted = await s.host.startTeamLead("Budgeted target lead");
		const unbudgeted = await s.host.startTeamLead("Unbudgeted target lead");
		const addresses = await leadAddresses(s.host.harness);
		const budgetedAddr = [...addresses.entries()].find(([, id]) => id === budgeted.childId)![0];
		const unbudgetedAddr = [...addresses.entries()].find(([, id]) => id === unbudgeted.childId)![0];

		await recordLeadMaxCost(s.host.harness, budgeted.childId, 1.0);
		await setCostTarget(s.host.harness, { childId: budgeted.childId }, 0.5);
		expect(await enforceGoalBudget(s.host, { childId: budgeted.childId })).toBe("stopped");

		const steersBefore = fake.steered.length;
		await fake.postOnBoard(sender.childId, "Board update for both leads", [budgetedAddr, unbudgetedAddr]);
		clock.advance(0);
		await waitUntil(
			async () => fake.steered.slice(steersBefore),
			(steers) => steers.some((e) => e.childId === unbudgeted.childId && e.text.startsWith("Read board thread ")),
			5000,
		);
		clock.advance(0);
		await pause(100);

		expect(fake.steered.filter((e) => e.childId === budgeted.childId)).toEqual([]);
		const state = await webPageState(s.host, storeFile);
		expect(state.attention.filter((i) => i.childId === budgeted.childId && i.kind !== "cost-target")).toEqual([]);
	});
});

describe("Raise and Clear behavior", () => {
	it("keeps the goal stopped and the cost-target item open when raised to <= spend or <= 0", async () => {
		const { enforceGoalBudget, handleCostTargetPress } = await loadStopAtTarget();
		const s = await openScene();
		const gw = await openInMemoryGateway(s.host);
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 1.5);
		await setCostTarget(s.host.harness, { orchestratorId: "root" }, 1.0);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");

		const costItem = (await webPageState(s.host, storeFile)).attention.find((i) => i.kind === "cost-target")!;
		expect(costItem).toBeDefined();

		for (const amount of [1.5, 1.2, 0, -3]) {
			await handleCostTargetPress(s.host, costItem.actionHash, "raise", amount);
			expect(await spendAllowed(s.host, { orchestratorId: "root" })).toBe(false);
			const state = await webPageState(s.host, storeFile);
			expect(state.attention.filter((i) => i.kind === "cost-target"), `item stays open for amount=${amount}`).toHaveLength(1);
			const inputs = await textsOf(s.host.harness, s.host.orchestratorId, "user");
			expect(inputs.filter((t) => t.includes(ROOT_CHANGED_INPUT))).toEqual([]);
		}

		// Also via POST /api/cost-target to an amount <= spend keeps goal stopped and item open.
		const res = await gw.request("POST", "/api/cost-target", { usd: 1.5 });
		expect(res.status).toBe(200);
		expect(await spendAllowed(s.host, { orchestratorId: "root" })).toBe(false);
		expect((await webPageState(s.host, storeFile)).attention.filter((i) => i.kind === "cost-target")).toHaveLength(1);
	});

	it("closes the cost-target item and sends exact fixed host input with NO repo or secret grants on raise > spend or clear (usd: null)", async () => {
		const { enforceGoalBudget, handleCostTargetPress } = await loadStopAtTarget();
		const files: Record<string, string> = {};
		const fake = controllableRoute(files);
		const gated = gatedModel();
		const vaultDir = "/tmp/vault-stop-at-target";
		const redactor = createRedactor();
		const { port } = fakeProcessPort(files, structuredClone(READ_DONE));
		const portsWithVault = {
			...port,
			async run(argv: string[]) {
				if (argv[0] === "ls" && argv.at(-1) === vaultDir) return { exitCode: 0, stdout: "DEPLOY_KEY\n", stderr: "" };
				if (argv[0] === "cat" && argv[1] === `${vaultDir}/DEPLOY_KEY`) return { exitCode: 0, stdout: "super-secret-value\n", stderr: "" };
				return port.run(argv);
			},
		};
		const s = await openScene({
			files,
			fake,
			models: gated.models,
			ports: portsWithVault,
			secrets: { vaultDir, redactor },
		});
		const gw = await openInMemoryGateway(s.host);

		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 1.5);
		await setCostTarget(s.host.harness, { orchestratorId: "root" }, 1.0);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");
		const costItem = (await webPageState(s.host, storeFile)).attention.find((i) => i.kind === "cost-target")!;
		expect(costItem).toBeDefined();

		// When the fixed host input arrives, make the orchestrator attempt start_team_lead requesting secret & repo.
		gated.callNext("start_team_lead", { task: "Deploy with secret:DEPLOY_KEY and repo:org/repo" });
		const startsBefore = fake.started.length;
		await handleCostTargetPress(s.host, costItem.actionHash, "raise", 5.0);

		expect(await costTargetOf(s.host.harness, { orchestratorId: "root" })).toBe(5.0);
		expect(await spendAllowed(s.host, { orchestratorId: "root" })).toBe(true);
		expect((await webPageState(s.host, storeFile)).attention.filter((i) => i.kind === "cost-target")).toEqual([]);
		const userInputs = await waitUntil(
			() => textsOf(s.host.harness, s.host.orchestratorId, "user"),
			(texts) => texts.some((t) => t === ROOT_CHANGED_INPUT),
		);
		expect(userInputs).toContain(ROOT_CHANGED_INPUT);
		await waitUntil(() => isIdle(s.host.harness, s.host.orchestratorId), Boolean);
		// Fixed host input must grant NO repo and NO secret.
		expect(fake.started).toHaveLength(startsBefore);

		// Clearing with POST /api/cost-target { usd: null } after another budget stop also closes item and sends fixed host input.
		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 4000, 6.0);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");
		expect((await webPageState(s.host, storeFile)).attention.filter((i) => i.kind === "cost-target")).toHaveLength(1);
		const clearRes = await gw.request("POST", "/api/cost-target", { usd: null });
		expect(clearRes.status).toBe(200);
		expect(await costTargetOf(s.host.harness, { orchestratorId: "root" })).toBeNull();
		expect((await webPageState(s.host, storeFile)).attention.filter((i) => i.kind === "cost-target")).toEqual([]);
		const afterClear = await waitUntil(
			() => textsOf(s.host.harness, s.host.orchestratorId, "user"),
			(texts) => texts.filter((t) => t === ROOT_CHANGED_INPUT).length >= 2,
		);
		expect(afterClear.filter((t) => t === ROOT_CHANGED_INPUT).length).toBeGreaterThanOrEqual(2);
	});
});

describe("Stop press behavior", () => {
	it("stops goal/leads, sets noRestart, closes open items as withdrawn, and blocks later steer, press, or restart", async () => {
		const { enforceGoalBudget } = await loadStopAtTarget();
		const files: Record<string, string> = {};
		const fake = controllableRoute(files);
		let stopPlan: ((stop: SeenStop) => PlannedCall) | undefined = (stop) => ({
			name: "steer_team_lead",
			args: { childId: stop.childId, text: `${CONTINUE_TEXT} Extra work.` },
		});
		const model = steeringModel((stop, index) => (index === 0 ? stopPlan?.(stop) : undefined));
		const askGate = await loadReplyAskGate();
		const s = await openScene({ files, fake, models: model.models, gate: askGate });
		const gw = await openInMemoryGateway(s.host);

		const lead = await s.host.startTeamLead("Work with open item");
		await fake.deliverStop(lead.childId, "m5");
		const heldItem = (
			await waitUntil(
				async () => (await webPageState(s.host, storeFile)).attention,
				(items) => items.length >= 1,
			)
		)[0]!;
		await waitUntil(() => isIdle(s.host.harness, s.host.orchestratorId), Boolean);

		await recordOrchestratorUsage(s.host, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		await setCostTarget(s.host.harness, { orchestratorId: "root" }, 1.0);
		expect(await enforceGoalBudget(s.host, { orchestratorId: "root" })).toBe("stopped");
		const costItem = (await webPageState(s.host, storeFile)).attention.find((i) => i.kind === "cost-target")!;
		expect(costItem).toBeDefined();

		const stopsBefore = fake.stopped.length;
		const pressStopRes = await gw.request("POST", "/api/item", { actionHash: costItem.actionHash, decision: "stop" });
		expect(pressStopRes.status).toBe(200);

		expect(fake.stopped.length).toBeGreaterThan(stopsBefore);
		expect(fake.stopped).toContain(lead.childId);

		// noRestart set in team_lead_records.
		const records = (liveValues(storeFile, ["priority.team_lead_records"]).get("priority.team_lead_records") ?? []) as { leads?: Record<string, { noRestart?: string }> }[];
		const noRestart = records.at(-1)?.leads?.[lead.childId]?.noRestart;
		expect(typeof noRestart).toBe("string");
		expect(noRestart!.length).toBeGreaterThan(0);

		// All open items (cost-target + held steer) closed as withdrawn.
		expect((await webPageState(s.host, storeFile)).attention).toEqual([]);
		const closed = listClosedItems(storeFile);
		expect(closed.find((c) => c.item.actionHash === costItem.actionHash)?.reason).toBe("withdrawn");
		expect(closed.find((c) => c.item.actionHash === heldItem.actionHash)?.reason).toBe("withdrawn");

		// No later steer, press, or restart can start the lead again.
		const restartsBefore = fake.restarted.length;
		const steersBefore = fake.steered.length;
		await expect(s.host.restartIfStopped(lead.childId)).rejects.toThrow(NoRestartError);
		expect(fake.restarted).toHaveLength(restartsBefore);
		expect(await pressItem(s.host, heldItem.actionHash, "allow")).not.toBe("sent");
		expect(fake.steered).toHaveLength(steersBefore);
	});
});

describe("Restart survival", () => {
	it("remains stopped and blocked after host close + reopen on the same SQLite store until raised or cleared", async () => {
		const { enforceGoalBudget } = await loadStopAtTarget();
		const files: Record<string, string> = {};
		const fake1 = controllableRoute(files);
		const s1 = await openScene({ files, fake: fake1 });
		const lead = await s1.host.startTeamLead("Survive restart");
		await recordOrchestratorUsage(s1.host, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		await setCostTarget(s1.host.harness, { orchestratorId: "root" }, 1.0);
		expect(await enforceGoalBudget(s1.host, { orchestratorId: "root" })).toBe("stopped");
		await closeHost(s1.host);

		// Reopen host on the same store.
		const fake2 = controllableRoute(files);
		const s2 = await openScene({ files, fake: fake2 });
		const gw2 = await openInMemoryGateway(s2.host);

		expect(await spendAllowed(s2.host, { orchestratorId: "root" })).toBe(false);
		const state2 = await webPageState(s2.host, storeFile);
		expect(state2.attention.filter((i) => i.kind === "cost-target")).toHaveLength(1);

		// Engineer messages and stop delivery remain blocked after restart.
		const refused = await gw2.request("POST", "/api/answer", { text: "Resume after restart", requestId: "restart-refused-1" });
		expect(refused.status).toBeGreaterThanOrEqual(400);
		const inputsBefore = (await textsOf(s2.host.harness, s2.host.orchestratorId, "user")).length;
		await fake2.deliverStop(lead.childId, "m6");
		await pause(100);
		expect((await textsOf(s2.host.harness, s2.host.orchestratorId, "user")).slice(inputsBefore).filter((t) => t.includes("m6"))).toEqual([]);

		// Raising budget via POST /api/cost-target unblocks the goal and closes the item.
		const raiseRes = await gw2.request("POST", "/api/cost-target", { usd: 5.0 });
		expect(raiseRes.status).toBe(200);
		expect(await spendAllowed(s2.host, { orchestratorId: "root" })).toBe(true);
		expect((await webPageState(s2.host, storeFile)).attention.filter((i) => i.kind === "cost-target")).toEqual([]);
		const accepted = await gw2.request("POST", "/api/answer", { text: "Now resumed", requestId: "restart-accepted-1" });
		expect(accepted.status).toBe(200);
	});

	it("arms no recovery timers via recovery.start() and resumes no interrupted turn on reopen of a stopped goal", async () => {
		const { enforceGoalBudget } = await loadStopAtTarget();
		const configFile = join(dir, "priority-reopen.yaml");
		await writeFile(configFile, "version: 1\nmodels:\n  team_lead: nvidia/nemotron\n  team_lead_fallbacks:\n    - openrouter/deepseek\n");

		const files: Record<string, string> = {};
		const fake1 = controllableRoute(files);
		const gated1 = gatedModel();
		const timers1: { ms: number; run: () => unknown; cancelled: boolean }[] = [];
		const s1 = await openScene({
			files,
			fake: fake1,
			configFile,
			models: gated1.models,
			recoveryTimer: (run, ms) => {
				const timer = { ms, run, cancelled: false };
				timers1.push(timer);
				return () => {
					timer.cancelled = true;
				};
			},
		});

		const lead = await s1.host.startTeamLead("Interrupted lead");
		files[`/tmp/priority-dev/stop-at-target/${lead.childId}.jsonl`] = `${JSON.stringify({ type: "session", version: 3, id: "s-reopen", cwd: "/work" })}\n${JSON.stringify({ type: "message", id: "m-err-reopen", timestamp: new Date().toISOString(), message: { role: "assistant", content: [], stopReason: "error", errorMessage: '429 {"title":"Too Many Requests"}' } })}\n`;
		await fake1.deliverStop(lead.childId, "m-err-reopen");
		await waitUntil(
			async () => timers1.filter((t) => !t.cancelled).length,
			(count) => count === 1,
			5000,
		);

		// Start an orchestrator turn and leave it in-flight when budget stops the goal and the host closes.
		gated1.hold();
		await admitHostInput(s1.host.harness, s1.host.orchestratorId, "Interrupted turn before budget stop", "req-reopen-interrupted", ENGINEER_ENTRY);
		await waitUntil(
			async () => gated1.requests.length,
			(count) => count === 1,
			5000,
		);
		await recordOrchestratorUsage(s1.host, "openrouter/anthropic/claude-sonnet", 1000, 2.0);
		await setCostTarget(s1.host.harness, { orchestratorId: "root" }, 1.0);
		expect(await enforceGoalBudget(s1.host, { orchestratorId: "root" }, { abortTurn: false })).toBe("stopped");
		await closeHost(s1.host);
		gated1.release();

		// Reopen on the same store: recovery.start() must arm no timers and no interrupted turn may resume.
		const fake2 = controllableRoute(files);
		const gated2 = gatedModel();
		const timers2: { ms: number; run: () => unknown; cancelled: boolean }[] = [];
		const s2 = await openScene({
			files,
			fake: fake2,
			configFile,
			models: gated2.models,
			recoveryTimer: (run, ms) => {
				const timer = { ms, run, cancelled: false };
				timers2.push(timer);
				return () => {
					timer.cancelled = true;
				};
			},
		});
		await pause(200);

		expect(await spendAllowed(s2.host, { orchestratorId: "root" })).toBe(false);
		expect(timers2.filter((t) => !t.cancelled), "recovery.start() must arm no timers on reopen").toEqual([]);
		expect(gated2.requests, "no interrupted turn may resume on reopen of a stopped goal").toEqual([]);
		expect(fake2.restarted).toEqual([]);
		expect(fake2.steered).toEqual([]);
		expect((await webPageState(s2.host, storeFile)).attention.filter((i) => i.kind === "cost-target")).toHaveLength(1);
	});
});

describe("Target isolation", () => {
	it("stops only the budgeted childId and leaves other leads and root unblocked", async () => {
		const { enforceGoalBudget, handleCostTargetPress } = await loadStopAtTarget();
		const files: Record<string, string> = {};
		const fake = controllableRoute(files);
		const gated = gatedModel();
		const s = await openScene({ files, fake, models: gated.models, gate: ALLOW_ALL_GATE });
		const gw = await openInMemoryGateway(s.host);

		const leadA = await s.host.startTeamLead("Budgeted lead A");
		const leadB = await s.host.startTeamLead("Unbudgeted lead B");
		await recordLeadMaxCost(s.host.harness, leadA.childId, 0.6);
		await recordLeadMaxCost(s.host.harness, leadB.childId, 0.1);

		// Budget set only on leadA.
		const setRes = await gw.request("POST", "/api/cost-target", { childId: leadA.childId, usd: 0.5 });
		expect(setRes.status).toBe(200);
		expect(await enforceGoalBudget(s.host, { childId: leadA.childId })).toBe("stopped");

		expect(fake.stopped).toContain(leadA.childId);
		expect(fake.stopped).not.toContain(leadB.childId);
		expect(await spendAllowed(s.host, { childId: leadA.childId })).toBe(false);
		expect(await spendAllowed(s.host, { childId: leadB.childId })).toBe(true);
		expect(await spendAllowed(s.host, { orchestratorId: "root" })).toBe(true);

		const costItems = (await webPageState(s.host, storeFile)).attention.filter((i) => i.kind === "cost-target");
		expect(costItems).toHaveLength(1);
		expect(costItems[0]!.childId).toBe(leadA.childId);

		// Root orchestrator still accepts engineer messages, and leadB can still be steered.
		gated.callNext("steer_team_lead", { childId: leadB.childId, text: CONTINUE_TEXT });
		const engRes = await gw.request("POST", "/api/answer", { text: "Steer lead B only.", requestId: "iso-root-1" });
		expect(engRes.status).toBe(200);
		await waitUntil(() => isIdle(s.host.harness, s.host.orchestratorId), Boolean);
		expect(fake.steered.some((entry) => entry.childId === leadB.childId)).toBe(true);

		// Steering leadA is still blocked.
		const steersA = fake.steered.filter((entry) => entry.childId === leadA.childId).length;
		gated.callNext("steer_team_lead", { childId: leadA.childId, text: CONTINUE_TEXT });
		await admitHostInput(s.host.harness, s.host.orchestratorId, "Try steer lead A.", "iso-steer-a", ENGINEER_ENTRY);
		await waitUntil(() => isIdle(s.host.harness, s.host.orchestratorId), Boolean);
		expect(fake.steered.filter((entry) => entry.childId === leadA.childId)).toHaveLength(steersA);

		// Raising leadA's budget closes its cost-target item and sends the exact single-lead fixed host input.
		await handleCostTargetPress(s.host, costItems[0]!.actionHash, "raise", 2.0);
		expect((await webPageState(s.host, storeFile)).attention.filter((i) => i.kind === "cost-target")).toEqual([]);
		const expectedInput = leadChangedInput(leadA.childId);
		const inputs = await waitUntil(
			() => textsOf(s.host.harness, s.host.orchestratorId, "user"),
			(texts) => texts.some((t) => t === expectedInput),
		);
		expect(inputs).toContain(expectedInput);
	});
});
