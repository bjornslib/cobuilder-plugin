import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine, modelTable } from "../test_support/fake_team_lead_machine.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";
import { CONTINUE_TEXT } from "./provider_recovery.ts";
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

async function openHost(world: World) {
	const { entries, ports, machine, storeFile, configFile } = world;
	const timers: { ms: number; run: () => unknown }[] = [];
	const route = (await loadCreateRpcTeamLeadRoute())({ machine, sessionDir: "/tmp/priority-dev-recovery" } as never) as TeamLeadRoute;
	const host = await startOversightHost({
		storeFile,
		configFile,
		model: SCRIPTED_MODEL,
		models: gatedModel().models,
		route,
		ports,
		notifier: (await fakeNotifier(storeFile)).notifier,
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
});
