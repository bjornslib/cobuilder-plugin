import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message } from "@earendil-works/pi-ai";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened, type FakeRpcProcess } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { openAttentionItems } from "../attention_notification/attention_item.ts";
import { listClosedItems } from "../attention_notification/closed_item.ts";
import { openAsk } from "../attention_notification/open_ask.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import type { TeamLeadRecord, TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { noRestartOf } from "../team_lead_registry/team_lead_records.ts";
import { askEngineer } from "../waiting_lead/held_steer.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine, modelTable, standInTeamLeadMachine, type FakeOpen } from "../test_support/fake_team_lead_machine.ts";
import { fakeRoute, loadStartOversightHost, type OversightHostOptions } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";

// Slice 8, "One call takes a team lead down" (epic ensemble-shapes/S3).
// Tests takeDownTeamLead(host, childId) and the orchestrator tool `take_down_team_lead`:
// process stop & recovery timer cancellation, closing open attention items with "taken down",
// preserving session & TeamLeadRecord (stoppedAt, no noRestart) for restart_team_lead,
// unmerged branch commit reporting via git, idempotency, unknown childId handling, and oversight_tools registration.

type TakeDownResult = {
	childId: string;
	stopped: boolean;
	closedItems: number[];
	wipSaved: boolean;
	unmerged: { branch: string; aheadBy: number } | null;
};

type TakeDownModule = {
	takeDownTeamLead(host: unknown, childId: string): Promise<TakeDownResult>;
};

const TAKE_DOWN_SPECIFIER = "./take_down_tool.ts";

async function loadTakeDownTeamLead(): Promise<TakeDownModule["takeDownTeamLead"]> {
	// Variable specifier ensures vitest collects cleanly and fails strictly on assertions before Slice 8 exists.
	const mod = (await import(/* @vite-ignore */ TAKE_DOWN_SPECIFIER).catch(() => null)) as Partial<TakeDownModule> | null;
	expect(mod, "goal_delivery/take_down_tool.ts must exist").not.toBeNull();
	expect(typeof mod!.takeDownTeamLead, "take_down_tool.ts must export takeDownTeamLead").toBe("function");
	return mod!.takeDownTeamLead!;
}

const NOW = 1_700_000_000_000;
const TIMEOUT = 30_000;

let dir: string;
let storeFile: string;
const openHarnesses: Harness[] = [];

beforeEach(async () => {
	resetOpened();
	dir = await mkdtemp(join(tmpdir(), "take-down-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of openHarnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

function autoExitOpenProcess(): FakeOpen {
	return async (connection, options) => {
		const proc = (await fakeOpenProcess(connection, options as never)) as FakeRpcProcess;
		const origCloseStdin = proc.closeStdin;
		const origClose = proc.close;
		proc.closeStdin = () => {
			origCloseStdin();
			proc.exit(0);
		};
		proc.close = () => {
			origClose();
			proc.exit(143);
		};
		return proc;
	};
}

function scriptedToolModels(): {
	models: Models;
	offeredTools: string[];
	calls: { toolNames: string[] }[];
} {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const offeredTools: string[] = [];
	const calls: { toolNames: string[] }[] = [];

	const router: FauxResponseFactory = async ({ messages }) => {
		const toolNames: string[] = [];
		for (const message of messages) {
			if (message.role === "system") {
				for (const tool of message.toolsAdded ?? []) {
					toolNames.push(tool.name);
					if (!offeredTools.includes(tool.name)) offeredTools.push(tool.name);
				}
			}
		}
		calls.push({ toolNames });
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user" && text.startsWith("CALL ")) {
			const planned = JSON.parse(text.slice(5)) as { name: string; args: Record<string, unknown> }[];
			return fauxAssistantMessage(
				planned.map((call) => fauxToolCall(call.name, call.args)),
				{ stopReason: "toolUse" },
			);
		}
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 100 }, () => router));
	return { models, offeredTools, calls };
}

async function submitAndReadToolResults(
	harness: Harness,
	orchestratorId: string,
	content: string,
): Promise<{ toolName: string; text: string; isError: boolean }[]> {
	const conv = (await harness.conversation(Number(orchestratorId) as ConversationId, context))!;
	const before = (await conv.context(context)).messages.filter((m) => m.role === "toolResult").length;
	const sub = await conv.submit({ type: "input", content, requestId: `req-${Date.now()}-${Math.random()}`, whenBusy: "followUp" }, context);
	await sub.wait(context);
	const after = (await conv.context(context)).messages.filter((m) => m.role === "toolResult");
	return after.slice(before).map((message: Message) => {
		const res = message as Extract<Message, { role: "toolResult" }>;
		return {
			toolName: res.toolName,
			text: res.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
			isError: res.isError === true,
		};
	});
}

function storedTeamLeadRecords(file: string): Record<string, TeamLeadRecord & { stoppedAt?: number }> {
	const docs = liveValues(file, ["priority.team_lead_records"]).get("priority.team_lead_records") as { leads?: Record<string, TeamLeadRecord & { stoppedAt?: number }> }[] | undefined;
	return docs?.[0]?.leads ?? {};
}

function makeStoppableFakeRoute() {
	const base = fakeRoute();
	let nextSeq = 0;
	const stopped = new Set<string>();
	const stopCalls: string[] = [];
	const workFolders = new Map<string, string>();

	base.route.start = async (task, options) => {
		nextSeq += 1;
		const childId = nextSeq === 1 ? CHILD_ID : `${CHILD_ID}-${nextSeq}`;
		base.started.push(task);
		const { model, subAgentModel } = (options ?? {}) as { model?: string; subAgentModel?: string };
		base.startOptions.push({ ...(model === undefined ? {} : { model }), ...(subAgentModel === undefined ? {} : { subAgentModel }) });
		return { childId, sessionFile: `${TEAM_LEAD_FILE}.${nextSeq}` };
	};
	base.route.running = (childId) => !stopped.has(childId);
	base.route.stop = async (childId) => {
		stopCalls.push(childId);
		stopped.add(childId);
	};
	base.route.workFolder = (childId) => workFolders.get(childId);

	return {
		...base,
		stopCalls,
		stopped,
		workFolders,
	};
}

function createTempGitRepo(baseDir: string, branch: string, commitsAhead: number): string {
	const gitEnv = {
		...process.env,
		GIT_AUTHOR_NAME: "Test",
		GIT_AUTHOR_EMAIL: "test@example.test",
		GIT_COMMITTER_NAME: "Test",
		GIT_COMMITTER_EMAIL: "test@example.test",
	};
	const seedDir = join(baseDir, "seed");
	const upstreamDir = join(baseDir, "upstream.git");
	const workDir = join(baseDir, "work");
	execFileSync("git", ["init", "-q", "-b", "main", seedDir], { env: gitEnv });
	writeFileSync(join(seedDir, "README.md"), "base readme\n", "utf8");
	execFileSync("git", ["-C", seedDir, "add", "README.md"], { env: gitEnv });
	execFileSync("git", ["-C", seedDir, "commit", "-q", "-m", "initial commit"], { env: gitEnv });
	execFileSync("git", ["clone", "-q", "--bare", seedDir, upstreamDir], { env: gitEnv });
	execFileSync("git", ["clone", "-q", upstreamDir, workDir], { env: gitEnv });
	execFileSync("git", ["-C", workDir, "checkout", "-q", "-b", branch], { env: gitEnv });
	for (let i = 1; i <= commitsAhead; i += 1) {
		writeFileSync(join(workDir, `work-${i}.txt`), `commit ${i}\n`, "utf8");
		execFileSync("git", ["-C", workDir, "add", `work-${i}.txt`], { env: gitEnv });
		execFileSync("git", ["-C", workDir, "commit", "-q", "-m", `work commit ${i}`], { env: gitEnv });
	}
	return workDir;
}

describe("takeDownTeamLead: process stop, timer cancellation, item closure, and session preservation", () => {
	it("stops the running team lead via route.stop, cancels any active providerRecovery timer, and does not trigger a process-exit item", { timeout: TIMEOUT }, async () => {
		const takeDownTeamLead = await loadTakeDownTeamLead();
		const sessionDir = join(dir, "sessions");
		const workDir = join(dir, "work");
		await mkdir(sessionDir, { recursive: true });
		await mkdir(workDir, { recursive: true });
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, "version: 1\nmodels:\n  team_lead: openrouter/some/model\n");

		const entries: object[] = [{ type: "session", version: 3, id: "lead-session", cwd: workDir }];
		const line = (value: unknown) => `${JSON.stringify(value)}\n`;
		const text = () => entries.map(line).join("");
		const ports: ProcessPort = {
			async run(argv) {
				if (argv.some((arg) => arg.includes("session") || arg.includes("team-lead-"))) return { exitCode: 0, stdout: text(), stderr: "" };
				if (argv.includes("read")) {
					return {
						exitCode: 0,
						stdout: JSON.stringify({
							session_id: "lead-session",
							leaf_id: piSession.newestLeafId(text()),
							brief: "none",
							status: "open",
							needs_human: false,
							priority: "P2",
							steps: [],
							abstain: null,
						}),
						stderr: "",
					};
				}
				return { exitCode: 127, stdout: "", stderr: "unsupported" };
			},
		};
		const machine = fakeTeamLeadMachine(workDir, {}, autoExitOpenProcess(), false, {
			run: async (argv) => {
				if (argv.some((arg) => arg.includes("session") || arg.includes("team-lead-"))) return { exitCode: 0, stdout: text(), stderr: "" };
				if (argv.includes("--list-models")) return { exitCode: 0, stdout: modelTable(["openrouter/some/model"]), stderr: "" };
				return undefined;
			},
		});
		const route = (await loadCreateRpcTeamLeadRoute())({ machine, sessionDir } as never) as TeamLeadRoute;
		const recoveryTimers: { ms: number; run: () => unknown; cancelled: boolean }[] = [];
		const exitTimers: { ms: number; run: () => unknown }[] = [];
		const notifications = await fakeNotifier(storeFile);
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			configFile,
			model: SCRIPTED_MODEL,
			models: scriptedToolModels().models,
			route,
			ports,
			notifier: notifications.notifier,
			now: () => NOW,
			recoveryTimer: (run, ms) => {
				const timer = { ms, run, cancelled: false };
				recoveryTimers.push(timer);
				return () => {
					timer.cancelled = true;
				};
			},
			exitTimer: (run, ms) => {
				const timer = { ms, run };
				exitTimers.push(timer);
				return () => {};
			},
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Implement feature X");
		expect(route.running?.(childId)).toBe(true);

		// Trigger a provider failure so providerRecovery arms an active timer for childId.
		const proc = opened.calls[0]!.process;
		proc.emitStdout(line({ type: "agent_start" }));
		entries.push({
			type: "message",
			id: `m${entries.length}`,
			timestamp: new Date().toISOString(),
			message: { role: "assistant", content: [], stopReason: "error", errorMessage: "429 rate limit exceeded" },
		});
		proc.emitStdout(line({ type: "agent_settled" }));

		await waitUntil(() => recoveryTimers.length, (count) => count === 1, 5_000);
		expect(recoveryTimers[0]!.cancelled).toBe(false);

		const result = await takeDownTeamLead(host, childId);

		expect(result.childId).toBe(childId);
		expect(result.stopped).toBe(true);
		expect(route.running?.(childId)).toBe(false);
		expect(proc.stdinClosed).toBe(true);
		expect(recoveryTimers[0]!.cancelled).toBe(true);
		expect(exitTimers).toEqual([]);
	});

	it("closes every open attention item for childId with reason 'taken down' and leaves other leads' items untouched", { timeout: TIMEOUT }, async () => {
		const takeDownTeamLead = await loadTakeDownTeamLead();
		const { port } = fakeProcessPort({ [`${TEAM_LEAD_FILE}.1`]: "", [`${TEAM_LEAD_FILE}.2`]: "" });
		const fake = makeStoppableFakeRoute();
		const notifications = await fakeNotifier(storeFile);
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedToolModels().models,
			route: fake.route,
			ports: port,
			notifier: notifications.notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const leadA = await host.startTeamLead("Task A");
		const leadB = await host.startTeamLead("Task B");

		const askDeps = { harness: host.harness, state: host.steering.state, now: () => NOW, notifier: notifications.notifier };
		const itemA1 = await openAsk(
			{ kind: "question", childId: leadA.childId, source: "q-a1", text: "Question for A?", reason: "Needs answer" },
			askDeps,
		);
		await askEngineer(
			askDeps,
			{ verdict: "ASK", ruleId: "rule-ask", actionHash: "hash-steer-a2", readingHash: "read-1" },
			{ childId: leadA.childId, text: "Steer for A", createdAt: NOW },
		);
		const itemB1 = await openAsk(
			{ kind: "question", childId: leadB.childId, source: "q-b1", text: "Question for B?", reason: "Needs answer" },
			askDeps,
		);
		const itemUnowned = await openAsk(
			{ kind: "question", source: "q-root", text: "Root question?", reason: "Needs answer" },
			askDeps,
		);

		const openBefore = await openAttentionItems(host.harness, host.storage);
		const itemA2 = openBefore.find((item) => item.actionHash === "hash-steer-a2");
		expect(itemA1).not.toBeNull();
		expect(itemA2).toBeDefined();
		expect(itemB1).not.toBeNull();
		expect(itemUnowned).not.toBeNull();
		expect(openBefore).toHaveLength(4);

		const result = await takeDownTeamLead(host, leadA.childId);

		const expectedClosed = [itemA1!.number!, itemA2!.number!].toSorted((a, b) => a - b);
		expect([...result.closedItems].toSorted((a, b) => a - b)).toEqual(expectedClosed);

		const openAfter = await openAttentionItems(host.harness, host.storage);
		expect(openAfter.map((item) => item.number).toSorted((a, b) => a! - b!)).toEqual(
			[itemB1!.number!, itemUnowned!.number!].toSorted((a, b) => a - b),
		);

		const closed = listClosedItems(storeFile);
		const closedByHash = new Map(closed.map((c) => [c.item.actionHash, c]));
		expect(closedByHash.get(itemA1!.actionHash)?.reason).toBe("taken down");
		expect(closedByHash.get("hash-steer-a2")?.reason).toBe("taken down");
		expect(closedByHash.has(itemB1!.actionHash)).toBe(false);
		expect(closedByHash.has(itemUnowned!.actionHash)).toBe(false);
		expect(fake.stopCalls).toEqual([leadA.childId]);
		expect(fake.route.running?.(leadB.childId)).toBe(true);
	});

	it("preserves session file and TeamLeadRecord (recording stoppedAt without noRestart), and restart_team_lead resumes on the exact same session and model", { timeout: TIMEOUT }, async () => {
		const takeDownTeamLead = await loadTakeDownTeamLead();
		const sessionDir = join(dir, "sessions");
		const workDir = join(dir, "work");
		await mkdir(sessionDir, { recursive: true });
		await mkdir(workDir, { recursive: true });
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, "version: 1\nmodels:\n  team_lead: openrouter/some/model\n");

		const machine = fakeTeamLeadMachine(workDir, {}, autoExitOpenProcess(), false, {
			run: async (argv) => {
				if (argv.includes("--list-models")) return { exitCode: 0, stdout: modelTable(["openrouter/some/model"]), stderr: "" };
				return undefined;
			},
		});
		const route = (await loadCreateRpcTeamLeadRoute())({ machine, sessionDir } as never) as TeamLeadRoute;
		const { port } = fakeProcessPort({});
		const model = scriptedToolModels();
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			configFile,
			model: SCRIPTED_MODEL,
			models: model.models,
			route,
			ports: port,
			notifier: (await fakeNotifier(storeFile)).notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId, sessionFile } = await host.startTeamLead("Long running task");
		await writeFile(sessionFile, '{"type":"session","id":"s1"}\n', "utf8");
		expect(existsSync(sessionFile)).toBe(true);
		expect(opened.calls).toHaveLength(1);
		const firstArgv = opened.calls[0]!.options.argv;

		const result = await takeDownTeamLead(host, childId);
		expect(result.stopped).toBe(true);
		expect(route.running?.(childId)).toBe(false);
		expect(existsSync(sessionFile)).toBe(true);
		expect(await noRestartOf(host.harness, childId)).toBeUndefined();

		const record = storedTeamLeadRecords(storeFile)[childId];
		expect(record).toBeDefined();
		expect(record!.noRestart).toBeUndefined();
		expect(typeof record!.stoppedAt).toBe("number");
		expect(record!.sessionFile).toBe(sessionFile);
		expect(record!.model).toBe("openrouter/some/model");

		// Calling restart_team_lead via the orchestrator restarts on the exact same session file and model.
		const results = await submitAndReadToolResults(
			host.harness,
			host.orchestratorId,
			`CALL ${JSON.stringify([{ name: "restart_team_lead", args: { childId } }])}`,
		);
		expect(results).toHaveLength(1);
		expect(results[0]!.isError).toBe(false);
		expect(results[0]!.text).toContain("started again on its session");

		expect(opened.calls).toHaveLength(2);
		const secondArgv = opened.calls[1]!.options.argv;
		expect(secondArgv[secondArgv.indexOf("--session") + 1]).toBe(sessionFile);
		expect(secondArgv[secondArgv.indexOf("--provider") + 1]).toBe(firstArgv[firstArgv.indexOf("--provider") + 1]);
		expect(secondArgv[secondArgv.indexOf("--model") + 1]).toBe(firstArgv[firstArgv.indexOf("--model") + 1]);
		expect(route.running?.(childId)).toBe(true);
	});
});

describe("takeDownTeamLead: unmerged git work detection and wipSaved", () => {
	it("reports unmerged: { branch, aheadBy } when the lead's git workdir has commits ahead of its default branch", { timeout: TIMEOUT }, async () => {
		const takeDownTeamLead = await loadTakeDownTeamLead();
		const repoBase = join(dir, "repo-ahead");
		await mkdir(repoBase, { recursive: true });
		const branch = `pl/${CHILD_ID}`;
		const workDir = createTempGitRepo(repoBase, branch, 2);

		const standIn = standInTeamLeadMachine(workDir);
		const fakePort = fakeProcessPort({ [`${TEAM_LEAD_FILE}.1`]: "" });
		const ports: ProcessPort = {
			run: (argv, options) => (argv[0] === "git" ? standIn.ports.run(argv, options) : fakePort.port.run(argv, options)),
		};
		const fake = makeStoppableFakeRoute();
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedToolModels().models,
			route: fake.route,
			ports,
			notifier: (await fakeNotifier(storeFile)).notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Implement git feature");
		fake.workFolders.set(childId, workDir);

		const result = await takeDownTeamLead(host, childId);

		expect(result.unmerged).toEqual({ branch, aheadBy: 2 });
		expect(typeof result.wipSaved).toBe("boolean");
	});

	it("reports unmerged: null when the lead's git workdir has 0 commits ahead of its default branch", { timeout: TIMEOUT }, async () => {
		const takeDownTeamLead = await loadTakeDownTeamLead();
		const repoBase = join(dir, "repo-clean");
		await mkdir(repoBase, { recursive: true });
		const branch = `pl/${CHILD_ID}`;
		const workDir = createTempGitRepo(repoBase, branch, 0);

		const standIn = standInTeamLeadMachine(workDir);
		const fakePort = fakeProcessPort({ [`${TEAM_LEAD_FILE}.1`]: "" });
		const ports: ProcessPort = {
			run: (argv, options) => (argv[0] === "git" ? standIn.ports.run(argv, options) : fakePort.port.run(argv, options)),
		};
		const fake = makeStoppableFakeRoute();
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedToolModels().models,
			route: fake.route,
			ports,
			notifier: (await fakeNotifier(storeFile)).notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Clean git feature");
		fake.workFolders.set(childId, workDir);

		const result = await takeDownTeamLead(host, childId);

		expect(result.unmerged).toBeNull();
		expect(typeof result.wipSaved).toBe("boolean");
	});

	it("reports unmerged: null and wipSaved: false when no git repo workdir exists", { timeout: TIMEOUT }, async () => {
		const takeDownTeamLead = await loadTakeDownTeamLead();
		const { port } = fakeProcessPort({ [`${TEAM_LEAD_FILE}.1`]: "" });
		const fake = makeStoppableFakeRoute();
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedToolModels().models,
			route: fake.route,
			ports: port,
			notifier: (await fakeNotifier(storeFile)).notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Non-repo task");

		const result = await takeDownTeamLead(host, childId);

		expect(result.unmerged).toBeNull();
		expect(result.wipSaved).toBe(false);
	});
});

describe("takeDownTeamLead & take_down_team_lead: refusal, idempotency, and oversight_tools registration", () => {
	it("rejects with a clean error on unknown childId without affecting running leads or open attention items", { timeout: TIMEOUT }, async () => {
		const takeDownTeamLead = await loadTakeDownTeamLead();
		const { port } = fakeProcessPort({ [`${TEAM_LEAD_FILE}.1`]: "" });
		const fake = makeStoppableFakeRoute();
		const notifications = await fakeNotifier(storeFile);
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedToolModels().models,
			route: fake.route,
			ports: port,
			notifier: notifications.notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Running task");
		const openItem = await openAsk(
			{ kind: "question", childId, source: "q-keep", text: "Keep open?", reason: "Still running" },
			{ harness: host.harness, state: host.steering.state, now: () => NOW, notifier: notifications.notifier },
		);
		expect(openItem).not.toBeNull();

		await expect(takeDownTeamLead(host, "unknown-lead-999")).rejects.toThrow(/unknown/i);

		expect(fake.stopCalls).toEqual([]);
		expect(fake.route.running?.(childId)).toBe(true);
		const openAfter = await openAttentionItems(host.harness, host.storage);
		expect(openAfter.map((item) => item.actionHash)).toEqual([openItem!.actionHash]);
	});

	it("is idempotent when called twice on an already-stopped lead", { timeout: TIMEOUT }, async () => {
		const takeDownTeamLead = await loadTakeDownTeamLead();
		const { port } = fakeProcessPort({ [`${TEAM_LEAD_FILE}.1`]: "" });
		const fake = makeStoppableFakeRoute();
		const notifications = await fakeNotifier(storeFile);
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedToolModels().models,
			route: fake.route,
			ports: port,
			notifier: notifications.notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Idempotent task");
		const item = await openAsk(
			{ kind: "question", childId, source: "q-idem", text: "Question?", reason: "Waiting" },
			{ harness: host.harness, state: host.steering.state, now: () => NOW, notifier: notifications.notifier },
		);

		const first = await takeDownTeamLead(host, childId);
		expect(first.stopped).toBe(true);
		expect(first.closedItems).toEqual([item!.number]);

		const second = await takeDownTeamLead(host, childId);
		expect(second.childId).toBe(childId);
		expect(typeof second.stopped).toBe("boolean");
		expect(second.closedItems).toEqual([]);
		expect(fake.route.running?.(childId)).toBe(false);
		expect(await noRestartOf(host.harness, childId)).toBeUndefined();
	});

	it("registers take_down_team_lead on oversight_tools and lets the orchestrator call it cleanly", { timeout: TIMEOUT }, async () => {
		const { port } = fakeProcessPort({ [`${TEAM_LEAD_FILE}.1`]: "" });
		const fake = makeStoppableFakeRoute();
		const notifications = await fakeNotifier(storeFile);
		const scripted = scriptedToolModels();
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scripted.models,
			route: fake.route,
			ports: port,
			notifier: notifications.notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Tool-driven takedown");
		const item = await openAsk(
			{ kind: "question", childId, source: "q-tool", text: "Question?", reason: "Waiting" },
			{ harness: host.harness, state: host.steering.state, now: () => NOW, notifier: notifications.notifier },
		);

		// First turn verifies `take_down_team_lead` is offered to the orchestrator on oversight_tools.
		await submitAndReadToolResults(host.harness, host.orchestratorId, "LIST_TOOLS");
		expect(scripted.offeredTools).toContain("take_down_team_lead");

		// Second turn invokes `take_down_team_lead` via the scripted orchestrator model.
		const results = await submitAndReadToolResults(
			host.harness,
			host.orchestratorId,
			`CALL ${JSON.stringify([{ name: "take_down_team_lead", args: { childId } }])}`,
		);
		expect(results).toHaveLength(1);
		expect(results[0]!.isError).toBe(false);
		expect(results[0]!.text).toContain(childId);

		expect(fake.stopCalls).toContain(childId);
		expect(fake.route.running?.(childId)).toBe(false);
		expect(await openAttentionItems(host.harness, host.storage)).toEqual([]);
		expect(listClosedItems(storeFile).find((c) => c.item.actionHash === item!.actionHash)?.reason).toBe("taken down");
		expect(storedTeamLeadRecords(storeFile)[childId]?.noRestart).toBeUndefined();
		expect(typeof storedTeamLeadRecords(storeFile)[childId]?.stoppedAt).toBe("number");
	});
});
