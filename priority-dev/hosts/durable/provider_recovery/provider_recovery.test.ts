import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { createRegistry, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { describe, expect, it, onTestFinished } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { createRedactor } from "../secret_sharing/secret_redaction.ts";
import { type OversightHostOptions, startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine, modelTable } from "../test_support/fake_team_lead_machine.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { liveValues, waitingWorkReport } from "../waiting_work_report/waiting_work_report.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";
import { CONTINUE_TEXT, providerRecovery } from "./provider_recovery.ts";
import { RETRY_WAITS_MS } from "./recovery_step.ts";

// The real host and route. Only the Pi process, the machine commands, and the timer are fakes.

const TIMEOUT = 60_000;
const NVIDIA = "nvidia/nemotron";
const DEEPSEEK = "openrouter/deepseek";
const RATE_LIMIT = '429 {"title":"Too Many Requests"}';
const NO_CREDIT = "402 Insufficient credits";
const line = (value: unknown) => `${JSON.stringify(value)}\n`;
const ran = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" });

type World = { entries: object[]; ports: ProcessPort; machine: TeamLeadMachine; storeFile: string; configFile: string };

function openMachine(listed: string[]): World {
	resetOpened();
	const entries: object[] = [{ type: "session", version: 3, id: "lead-session", cwd: "/work/app" }];
	const text = () => entries.map(line).join("");
	const ports: ProcessPort = {
		async run(argv) {
			if (sessionReadOf(argv) !== undefined) return ran(text());
			if (!argv.includes("read")) return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
			return ran(JSON.stringify({ session_id: "lead-session", leaf_id: piSession.newestLeafId(text()), brief: "none", status: "open", needs_human: false, priority: "P2", steps: [], abstain: null }));
		},
	};
	const run = async (argv: string[]) => (sessionReadOf(argv) !== undefined ? ran(text()) : argv.includes("--list-models") ? ran(modelTable(listed)) : undefined);
	const dir = mkdtempSync(join(tmpdir(), "provider-recovery-"));
	return { entries, ports, machine: fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, { run }), storeFile: join(dir, "store.sqlite"), configFile: join(dir, "priority.yaml") };
}

async function openHost(world: World, options: { secrets?: OversightHostOptions["secrets"]; wrapRoute?: (route: TeamLeadRoute) => TeamLeadRoute } = {}) {
	const { entries, ports, machine, storeFile, configFile } = world;
	const timers: { ms: number; run: () => unknown }[] = [];
	const gated = gatedModel();
	const fake = await fakeNotifier(storeFile);
	const rawRoute = (await loadCreateRpcTeamLeadRoute())({ machine, sessionDir: "/tmp/priority-dev-recovery" } as never) as TeamLeadRoute;
	const route = options.wrapRoute ? options.wrapRoute(rawRoute) : rawRoute;
	const host = await startOversightHost({
		storeFile,
		configFile,
		model: SCRIPTED_MODEL,
		models: gated.models,
		route,
		ports,
		notifier: fake.notifier,
		...(options.secrets === undefined ? {} : { secrets: options.secrets }),
		recoveryTimer: (run, ms) => {
			const timer = { ms, run };
			timers.push(timer);
			return () => void (timers.includes(timer) && timers.splice(timers.indexOf(timer), 1));
		},
	});
	let closed: Promise<void> | undefined;
	const close = () => (closed ??= host.harness.close(context));
	onTestFinished(close);
	const process = () => opened.calls.at(-1)!.process;
	const stop = (body: object) => {
		process().emitStdout(line({ type: "agent_start" }));
		entries.push({ type: "message", id: `m${entries.length}`, timestamp: new Date().toISOString(), message: { role: "assistant", content: [], ...body } });
		process().emitStdout(line({ type: "agent_settled" }));
	};
	return {
		host,
		close,
		timers,
		requests: gated.requests,
		notifier: fake,
		fail: (errorMessage: string) => stop({ stopReason: "error", errorMessage }),
		answer: () => stop({ stopReason: "stop", content: [{ type: "text", text: "I go on." }] }),
		waits: () => waitUntil(() => timers.length, (count) => count === 1, 5000),
		/** Run the one waiting timer, and let Pi take the message that it sends. */
		async elapse() {
			const before = opened.calls.reduce((sum, call) => sum + call.process.written.length, 0);
			const done = timers.shift()!.run();
			await waitUntil(() => opened.calls.reduce((sum, call) => sum + call.process.written.length, 0), (count) => count > before, 2000).catch(() => {});
			process().emitStdout(line({ type: "response", command: "prompt", success: true, data: { disposition: "started" } }));
			await done;
		},
		sent: () => process().written.join(""),
		modelNow: () => {
			const { argv } = opened.calls.at(-1)!.options;
			return `${argv[argv.indexOf("--provider") + 1]}/${argv[argv.indexOf("--model") + 1]}`;
		},
		state: () => webPageState(host, storeFile),
	};
}

const config = (fallbacks: string[]) => `version: 1\nmodels:\n  team_lead: ${NVIDIA}\n  team_lead_fallbacks: ${JSON.stringify(fallbacks)}\n`;

describe("the recovery of a team lead from a provider failure", () => {
	it("waits longer each time, then goes on with the fallback, and starts from new after an answer", { timeout: TIMEOUT }, async () => {
		const world = openMachine([NVIDIA, DEEPSEEK]);
		writeFileSync(world.configFile, config([DEEPSEEK]));
		const scene = await openHost(world);
		await scene.host.startTeamLead("Fix the reader queue");
		for (const ms of RETRY_WAITS_MS) {
			scene.fail(RATE_LIMIT);
			await scene.waits();
			expect(scene.timers[0]!.ms).toBeGreaterThan(ms - 5000);
			expect(scene.timers[0]!.ms).toBeLessThanOrEqual(ms);
			await scene.elapse();
			expect(scene.sent()).toContain(CONTINUE_TEXT);
			expect(scene.modelNow()).toBe(NVIDIA);
		}
		expect(opened.calls, "a new try needs no new process").toHaveLength(1);
		scene.fail(RATE_LIMIT);
		await scene.waits();
		expect(scene.timers[0]!.ms).toBe(0);
		await scene.elapse();
		expect(scene.modelNow()).toBe(DEEPSEEK);
		expect(scene.sent()).toContain(CONTINUE_TEXT);
		expect((await scene.state()).attention).toEqual([]);

		scene.answer();
		await waitUntil(async () => (await scene.state()).teamLeads[0]!.reading?.state, (state) => state === "read", 5000);
		scene.fail(RATE_LIMIT);
		await scene.waits();
		expect(scene.timers[0]!.ms, "the first wait again").toBeGreaterThan(RETRY_WAITS_MS[0]! - 5000);
		expect(scene.timers[0]!.ms).toBeLessThanOrEqual(RETRY_WAITS_MS[0]!);
	});

	it("asks the engineer once when nothing is left to try", { timeout: TIMEOUT }, async () => {
		const world = openMachine([NVIDIA, DEEPSEEK]);
		writeFileSync(world.configFile, config([DEEPSEEK]));
		const scene = await openHost(world);
		await scene.host.startTeamLead("Fix the reader queue");
		scene.fail("401 key");
		await scene.waits();
		await scene.elapse();
		expect(scene.modelNow()).toBe(DEEPSEEK);
		scene.fail(NO_CREDIT);
		const { attention } = await waitUntil(scene.state, (state) => state.attention.length > 0, 5000);
		expect(attention).toHaveLength(1);
		expect(attention[0]!.text).toContain("no credit");
		expect(scene.timers).toEqual([]);
	});

	it("skips a fallback that the machine cannot run", { timeout: TIMEOUT }, async () => {
		const world = openMachine([NVIDIA, DEEPSEEK]);
		writeFileSync(world.configFile, config(["ollama/missing", DEEPSEEK]));
		const scene = await openHost(world);
		await scene.host.startTeamLead("Fix the reader queue");
		scene.fail("401 key");
		await scene.waits();
		await scene.timers.shift()!.run();
		await scene.waits();
		await scene.elapse();
		expect(scene.modelNow()).toBe(DEEPSEEK);
	});

	it("goes on after a host restart, with a new process on the same model", { timeout: TIMEOUT }, async () => {
		const world = openMachine([NVIDIA]);
		writeFileSync(world.configFile, config([]));
		const first = await openHost(world);
		await first.host.startTeamLead("Fix the reader queue");
		first.fail(RATE_LIMIT);
		await first.waits();
		await first.close();
		const next = await openHost(world);
		await next.waits();
		await next.elapse();
		expect(opened.calls).toHaveLength(2);
		expect(next.modelNow()).toBe(NVIDIA);
		expect(next.sent()).toContain(CONTINUE_TEXT);
	});

	it("sends nothing when the team lead works again at the time of the new try", { timeout: TIMEOUT }, async () => {
		const world = openMachine([NVIDIA]);
		writeFileSync(world.configFile, config([]));
		const scene = await openHost(world);
		await scene.host.startTeamLead("Fix the reader queue");
		scene.fail(RATE_LIMIT);
		await scene.waits();
		opened.calls[0]!.process.emitStdout(line({ type: "agent_start" }));
		await scene.timers.shift()!.run();
		expect(scene.sent()).not.toContain(CONTINUE_TEXT);
	});

	it("runs zero orchestrator turns during active recovery and opens only one exhaustion item on duplicate failure stop", { timeout: TIMEOUT }, async () => {
		const world = openMachine([NVIDIA, DEEPSEEK]);
		writeFileSync(world.configFile, config([DEEPSEEK]));
		const scene = await openHost(world);
		await scene.host.startTeamLead("Fix the reader queue");
		for (let i = 0; i < RETRY_WAITS_MS.length; i++) {
			scene.fail(RATE_LIMIT);
			await scene.waits();
			await scene.elapse();
		}
		scene.fail(RATE_LIMIT);
		await scene.waits();
		await scene.elapse();
		expect(scene.modelNow()).toBe(DEEPSEEK);
		expect(scene.requests, "active recovery must admit host records without running orchestrator turns").toHaveLength(0);
		const records = await textsOf(scene.host.harness, scene.host.orchestratorId, "user");
		expect(records.length).toBeGreaterThanOrEqual(RETRY_WAITS_MS.length + 1);

		scene.fail(NO_CREDIT);
		const { attention } = await waitUntil(scene.state, (state) => state.attention.length > 0, 5000);
		expect(attention).toHaveLength(1);
		expect(attention[0]!.text).toContain("cannot go on");

		opened.calls.at(-1)!.process.emitStdout(line({ type: "agent_settled" }));
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect((await scene.state()).attention).toHaveLength(1);
		expect(waitingWorkReport(world.storeFile).attention).toHaveLength(1);
	});

	it("redacts a known secret when switchModel throws an error containing it", { timeout: TIMEOUT }, async () => {
		const secret = "or-v1-switch-secret-88c1a9f2";
		const redactor = createRedactor({ env: { OPENROUTER_API_KEY: secret }, keyNames: ["OPENROUTER_API_KEY"] });
		const world = openMachine([NVIDIA, DEEPSEEK]);
		writeFileSync(world.configFile, config([DEEPSEEK]));
		const scene = await openHost(world, {
			secrets: { vaultDir: "/tmp/unused-vault", redactor },
			wrapRoute: (route) => ({
				...route,
				restart: async (childId, model) => {
					if (model === DEEPSEEK) throw new Error(`Cannot start ${model}: rejected key ${secret}`);
					return route.restart(childId, model);
				},
			}),
		});
		await scene.host.startTeamLead("Fix the reader queue");
		scene.fail("401 key");
		await scene.waits();
		await scene.timers.shift()!.run();

		const { attention } = await waitUntil(scene.state, (state) => state.attention.length > 0, 5000);
		expect(attention).toHaveLength(1);
		expect(attention[0]!.text).toContain("cannot go on");
		expect(attention[0]!.text).not.toContain(secret);

		const stored = waitingWorkReport(world.storeFile).attention as { text?: string }[];
		expect(stored).toHaveLength(1);
		expect(stored[0]!.text).toContain("cannot go on");
		expect(stored[0]!.text).not.toContain(secret);
		expect(scene.notifier.sent[0]!.text).not.toContain(secret);
	});

	it("picks up newly saved team_lead_fallbacks from priority.yaml without restarting the host", { timeout: TIMEOUT }, async () => {
		const world = openMachine([NVIDIA, DEEPSEEK]);
		writeFileSync(world.configFile, config([]));
		const scene = await openHost(world);
		await scene.host.startTeamLead("Fix the reader queue");

		writeFileSync(world.configFile, config([DEEPSEEK]));
		scene.fail(NO_CREDIT);
		await scene.waits();
		expect(scene.timers[0]!.ms).toBe(0);
		await scene.elapse();
		expect(scene.modelNow()).toBe(DEEPSEEK);
		expect(scene.sent()).toContain(CONTINUE_TEXT);
	});

	it("re-arms the recovery timer and completes retry and fallback after a real SIGKILL", { timeout: 90_000 }, async () => {
		const world = openMachine([NVIDIA, DEEPSEEK]);
		writeFileSync(world.configFile, config([DEEPSEEK]));
		const sessionFile = join(world.storeFile, "..", "lead-session.jsonl");
		writeFileSync(sessionFile, line({ type: "session", version: 3, id: "lead-session", cwd: "/work/app" }));

		const killableHost = fileURLToPath(new URL("./killable_recovery_host.ts", import.meta.url));
		const resolveTs = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(error){if(s.startsWith(".")&&!s.endsWith(".ts"))return next(s+".ts",c);throw error}}})`;
		const killed = spawnSync(process.execPath, ["--import", resolveTs, killableHost, world.storeFile, world.configFile, sessionFile], { encoding: "utf8", timeout: 60_000 });
		expect(killed.stdout, killed.stderr).toContain("ARMED");
		expect(killed.signal).toBe("SIGKILL");

		resetOpened();
		const diskEntries = readFileSync(sessionFile, "utf8")
			.trim()
			.split("\n")
			.map((raw) => JSON.parse(raw) as object);
		world.entries.splice(0, world.entries.length, ...diskEntries);

		const next = await openHost(world);
		await next.waits();
		await next.elapse();
		expect(opened.calls).toHaveLength(1);
		expect(next.modelNow()).toBe(NVIDIA);
		expect(next.sent()).toContain(CONTINUE_TEXT);

		next.fail(NO_CREDIT);
		await next.waits();
		await next.elapse();
		expect(next.modelNow()).toBe(DEEPSEEK);
		expect(next.sent()).toContain(CONTINUE_TEXT);
	});
});

async function openRecoveryUnit(storeFile = join(mkdtempSync(join(tmpdir(), "recovery-unit-")), "store.sqlite")) {
	const storage = await openNodeSqliteStorage(storeFile);
	const harness = await Harness.open(storage, { models: createModels(), registry: createRegistry() }, BACKGROUND_CONTEXT);
	const timers: { ms: number; run: () => unknown }[] = [];
	const asked: { childId: string; source: string; text: string }[] = [];
	let closed = false;
	const close = async () => {
		if (!closed) {
			closed = true;
			await harness.close(BACKGROUND_CONTEXT);
		}
	};
	onTestFinished(close);
	return {
		storeFile,
		harness,
		timers,
		asked,
		close,
		setTimer: (run: () => unknown, ms: number) => {
			const timer = { ms, run };
			timers.push(timer);
			return () => void (timers.includes(timer) && timers.splice(timers.indexOf(timer), 1));
		},
	};
}

describe("provider recovery resilience against attempt and ask failures", () => {
	it("does not silently stall when restart throws during a retry attempt", { timeout: TIMEOUT }, async () => {
		const unit = await openRecoveryUnit();
		const recovery = providerRecovery({
			harness: () => unit.harness,
			now: () => 1_000_000,
			modelOf: async () => NVIDIA,
			models: () => [NVIDIA, DEEPSEEK],
			turnRunning: () => false,
			restart: async () => {
				throw new Error("docker daemon unavailable");
			},
			switchModel: async () => {},
			steer: async () => "queued",
			ask: async (childId, source, text) => void unit.asked.push({ childId, source, text }),
			setTimer: unit.setTimer,
		});
		onTestFinished(() => recovery.close());

		await recovery.failed("lead-1", "m1", { kind: "rate limit", message: RATE_LIMIT });
		expect(unit.timers).toHaveLength(1);
		await unit.timers.shift()!.run();

		expect(unit.asked.length > 0 || unit.timers.length > 0, "recovery must not stall with no active timer and no attention item when restart throws").toBe(true);
		if (unit.asked.length > 0) expect(unit.asked[0]!.text).toContain("docker daemon unavailable");
	});

	it("does not silently stall when steer is refused during recovery", { timeout: TIMEOUT }, async () => {
		const unit = await openRecoveryUnit();
		const recovery = providerRecovery({
			harness: () => unit.harness,
			now: () => 1_000_000,
			modelOf: async () => NVIDIA,
			models: () => [NVIDIA, DEEPSEEK],
			turnRunning: () => false,
			restart: async () => {},
			switchModel: async () => {},
			steer: async () => "refused",
			ask: async (childId, source, text) => void unit.asked.push({ childId, source, text }),
			setTimer: unit.setTimer,
		});
		onTestFinished(() => recovery.close());

		await recovery.failed("lead-1", "m1", { kind: "rate limit", message: RATE_LIMIT });
		expect(unit.timers).toHaveLength(1);
		await unit.timers.shift()!.run();

		expect(unit.asked.length > 0 || unit.timers.length > 0, "recovery must not stall with no active timer and no attention item when steer is refused").toBe(true);
		if (unit.asked.length > 0) expect(unit.asked[0]!.text.toLowerCase()).toMatch(/refused|took no message/);
	});

	it("does not clear Recoveries before d.ask() succeeds so reopening recovers or asks", { timeout: TIMEOUT }, async () => {
		const unit = await openRecoveryUnit();
		let failAsk = true;
		const recovery1 = providerRecovery({
			harness: () => unit.harness,
			now: () => 1_000_000,
			modelOf: async () => NVIDIA,
			models: () => [NVIDIA],
			turnRunning: () => false,
			restart: async () => {},
			switchModel: async () => {},
			steer: async () => "queued",
			ask: async (childId, source, text) => {
				if (failAsk) throw new Error("ask aborted before commit");
				unit.asked.push({ childId, source, text });
			},
			setTimer: unit.setTimer,
		});

		await recovery1.failed("lead-1", "m1", { kind: "rate limit", message: RATE_LIMIT });
		unit.timers.length = 0;

		await expect(recovery1.failed("lead-1", "m2", { kind: "no credit", message: NO_CREDIT })).rejects.toThrow("ask aborted before commit");
		recovery1.close();
		await unit.close();

		const docs = liveValues(unit.storeFile, ["priority.provider_recoveries"]).get("priority.provider_recoveries") as { leads: Record<string, unknown> }[] | undefined;
		expect(docs?.[0]?.leads["lead-1"], "Recoveries must not be cleared before d.ask() succeeds").toBeDefined();

		failAsk = false;
		const unit2 = await openRecoveryUnit(unit.storeFile);
		let retried = 0;
		const recovery2 = providerRecovery({
			harness: () => unit2.harness,
			now: () => 2_000_000,
			modelOf: async () => NVIDIA,
			models: () => [NVIDIA],
			turnRunning: () => false,
			restart: async () => {
				retried += 1;
			},
			switchModel: async () => {},
			steer: async () => "queued",
			ask: async (childId, source, text) => void unit2.asked.push({ childId, source, text }),
			setTimer: unit2.setTimer,
		});
		onTestFinished(() => recovery2.close());
		await recovery2.start();
		for (const timer of unit2.timers.splice(0)) await timer.run();
		expect(unit2.asked.length > 0 || retried > 0).toBe(true);
	});
});
