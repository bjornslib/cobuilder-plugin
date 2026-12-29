// The real oversight host and the real rpc route on fake processes, with a clock and a timer that the test drives.
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText } from "@earendil-works/pi-ai/providers/faux";
import { onTestFinished } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { openAttention } from "../attention_notification/attention_item.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { createRpcTeamLeadRoute } from "../stop_delivery/rpc_team_lead_route.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { type OversightHost, startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "./attention_modules.ts";
import { exportOf } from "./host_modules.ts";
import { SESSION_TEXT } from "./pi_session_file.ts";
import { READ_OUTPUT } from "./process_port.ts";
import { SCRIPTED_MODEL } from "./scripted_model.ts";
import { type FakeOpen, fakeTeamLeadMachine } from "./fake_team_lead_machine.ts";
import { context, isIdle, waitUntil } from "./transcript_reader.ts";
import { sessionReadOf } from "./session_read_argv.ts";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

/** The pinned contract of keep_awake/must_stay_awake.ts. */
export type WorkSigns = { turnRunning: boolean; orchestratorBusy: boolean; newestWaitSince?: number; lastWorkAt: number };
export type AwakeLimits = { afterWorkMs: number; whileWaitingMs: number };

/**
 * The pinned contract of keep_awake/keep_awake.ts. It resolves after the check of the host start.
 * `every` runs `run` each `ms` and returns the cancel; omitted, it is a real interval. `now` is omitted in the product.
 */
export type KeepAwake = (options: {
	host: OversightHost;
	route: TeamLeadRoute;
	beatFile: string;
	limits: AwakeLimits;
	now?(): number;
	every?(ms: number, run: () => Promise<void>): () => void;
}) => Promise<{ close(): void | Promise<void> }>;

export const DEFAULT_TEST_LIMITS: AwakeLimits = { afterWorkMs: 2 * HOUR, whileWaitingMs: 8 * HOUR };

export const AGENT_STARTED = '{"type":"agent_start"}\n';
export const AGENT_SETTLED = '{"type":"agent_settled","aborted":false}\n';
export const STEER_STARTED = '{"type":"response","command":"prompt","success":true,"data":{"disposition":"started"}}\n';

/** A team lead that stopped and waits on nobody, by the rule of `lead-waits-for-engineer`. */
export const NOT_WAITING = { ...READ_OUTPUT, stop_kind: "turn_end", status: "done", needs_human: false };

/** It starts at the real time, because a read of a stop stamps its Reading with the real time. */
export type Clock = { now(): number; advance(ms: number): void };

export function testClock(): Clock {
	let at = Date.now();
	return {
		now: () => at,
		advance(ms: number) {
			at += ms;
		},
	};
}

/** A model whose answer waits while `hold()` is in force. */
function heldModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	let gate = Promise.resolve();
	let release = () => {};
	faux.setResponses(
		Array.from({ length: 100 }, () => async () => {
			await gate;
			return fauxAssistantMessage(fauxText("Heard"));
		}),
	);
	return {
		models,
		hold() {
			const held = Promise.withResolvers<void>();
			gate = held.promise;
			release = held.resolve;
		},
		release: () => release(),
	};
}

export async function sceneFolder(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "keep-awake-"));
	onTestFinished(() => rm(dir, { recursive: true, force: true }));
	return dir;
}

/** The fake team lead processes of probes/. Only a test file may import probes, so each test hands them to the scene. */
export type FakeProcesses = {
	open: FakeOpen;
	opened: { calls: { process: { written: string[]; exited: Promise<number>; emitStdout(data: string): void; exit(code: number): void } }[] };
	reset(): void;
};

export const awakeHosts = (processes: FakeProcesses) => (o: HostRun) => awakeHost(processes, o);

type HostRun = { dir: string; clock: Clock; output?: object };

/** One host run on the store of `dir`. A second call on the same `dir`, after `close`, is a host restart. */
async function awakeHost(processes: FakeProcesses, o: HostRun) {
	processes.reset();
	const read = { output: o.output ?? READ_OUTPUT };
	const ports: ProcessPort = {
		async run(argv) {
			if (argv.includes("read")) return { exitCode: 0, stdout: JSON.stringify(read.output), stderr: "" };
			if (sessionReadOf(argv) !== undefined) return { exitCode: 0, stdout: SESSION_TEXT, stderr: "" };
			return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
		},
	};
	const route = createRpcTeamLeadRoute({ machine: fakeTeamLeadMachine("/work/box", {}, processes.open), sessionDir: "/tmp/priority-dev/sessions", codingHarness: piHarness });
	const model = heldModel();
	const storeFile = join(o.dir, "store.sqlite");
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route, ports, notifier: (await fakeNotifier(storeFile)).notifier, now: o.clock.now });
	let closed = false;
	const closers: (() => void | Promise<void>)[] = [];
	const close = async () => {
		if (closed) return;
		closed = true;
		model.release();
		for (const closer of closers) await closer();
		await host.harness.close(context);
	};
	onTestFinished(close);

	const idle = () => waitUntil(() => isIdle(host.harness, host.orchestratorId), (value) => value);
	const processOf = () => processes.opened.calls[0]!.process;
	return {
		host,
		route,
		model,
		storeFile,
		close,
		idle,
		processOf,
		/** A team lead whose process runs, with no turn yet. */
		startLead: () => host.startTeamLead("Fix the reader"),
		/** One turn of the lead from start to stop, and the orchestrator has answered its reading. */
		async runTurn() {
			const before = host.teamLeads()[0]?.lastStopAt;
			processOf().emitStdout(AGENT_STARTED);
			o.clock.advance(1);
			processOf().emitStdout(AGENT_SETTLED);
			await waitUntil(async () => host.teamLeads()[0]?.lastStopAt, (at) => at !== undefined && at !== before);
			await idle();
		},
		async openItem() {
			const decision = { verdict: "ASK" as const, ruleId: "no-match", actionHash: "action-1", readingHash: "" };
			await openAttention(decision, undefined, { harness: host.harness, state: () => ({ teamLeads: [], newestReadings: {} }), steer: { text: "May I push?", now: o.clock.now } });
		},
		/** Start the keeper with no beat file, so that the file then tells whether the start check wrote it. `tick` is one minute check, and it first removes the beat file, so it tells whether this check wrote it. */
		async keepAwake(limits: AwakeLimits = DEFAULT_TEST_LIMITS) {
			const keepAwake = await exportOf<KeepAwake>("../keep_awake/keep_awake.ts", "keepAwake");
			const beatFile = join(o.dir, "beat");
			await rm(beatFile, { force: true });
			const timer = { ms: 0, run: async () => {}, cancelled: false };
			const keeper = await keepAwake({
				host,
				route,
				beatFile,
				limits,
				now: o.clock.now,
				every: (ms, run) => {
					timer.ms = ms;
					timer.run = run;
					return () => {
						timer.cancelled = true;
					};
				},
			});
			closers.push(() => keeper.close());
			return {
				keeper,
				timer,
				beatFile,
				async tick() {
					await rm(beatFile, { force: true });
					await timer.run();
					return existsSync(beatFile);
				},
			};
		},
	};
}
