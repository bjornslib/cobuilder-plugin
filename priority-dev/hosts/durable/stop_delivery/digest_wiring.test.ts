// Slice 5, E0, "Host wiring": the host runs the digest of a lead at each stop and, while the lead works, once a minute.
//
// Contract:
//   startOversightHost takes `jobsRoot` (the jobs folder on the machine of the team leads) and `every(ms, run)`, which runs `run` each `ms` and
//   returns the cancel, as `keepAwake` has. A digest run is `priority advance SESSION_FILE --log-dir FOLDER` through `ports`, and the stop
//   read gets the same `--log-dir`. FOLDER is `<jobsRoot>/.host/digests/<childId>`. A lead with no job folder gets none.
//   No sandbox of a team lead or of an inspector mounts that folder.
//   At a stop, the stop read starts only after the digest run of the lead has ended, also when the run fails or ends at its process timeout.
//   The stop reaches the orchestrator and the page without a wait for either.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { isInside, parseBwrap } from "../test_support/bwrap_argv.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { openSandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadSandboxedInspectorArgv, loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { type OversightHostOptions, startOversightHost } from "../team_lead_oversight/oversight_host.ts";

const TIMEOUT = 60_000;
const JOBS = "/srv/jobs";
const FILE = `${JOBS}/${CHILD_ID}/session/lead.jsonl`;
const FOLDER = `${JOBS}/.host/digests/${CHILD_ID}`;
const ADVANCE = ["priority", "advance", FILE, "--log-dir", FOLDER];

/** A Pi session file of about `length` characters. */
function sessionOf(length: number): string {
	const header = { type: "session", version: 3, id: "lead-session", cwd: "/work/app" };
	const message = { type: "message", id: "m1", message: { role: "assistant", content: [{ type: "text", text: "x".repeat(length) }] } };
	return `${JSON.stringify(header)}\n${JSON.stringify(message)}\n`;
}

type Ran = { exitCode: number; stdout: string; stderr: string };

/** One `priority advance` that still runs: the process timeout that the host gave it, and its end. */
type Advance = { timeoutMs: number | undefined; end(exitCode: number): void };

/** The real oversight host with one team lead, on a fake machine and a fake timer. With `held`, each `priority advance` runs until the test ends it. */
async function open(jobsRoot: string | undefined, { held = false } = {}) {
	const storeFile = join(mkdtempSync(join(tmpdir(), "digest-wiring-")), "store.sqlite");
	const calls: string[][] = [];
	let text = sessionOf(100);
	let working = false;
	const running: Advance[] = [];
	const ports: ProcessPort = {
		async run(argv, { timeoutMs }) {
			calls.push(argv);
			const ran = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" });
			if (argv[0] === "cat") return ran(text);
			if (argv[0] === "wc") return ran(`${text.length} ${argv.at(-1)}\n`);
			if (argv[0] === "stat") return ran(`${text.length}\n`);
			if (argv[1] === "read") return ran(JSON.stringify(STEERABLE_READ_OUTPUT));
			if (argv[1] === "advance" && held) {
				const { promise, resolve } = Promise.withResolvers<Ran>();
				running.push({ timeoutMs, end: (exitCode) => resolve({ exitCode, stdout: "{}", stderr: exitCode === 0 ? "" : "the run ended early" }) });
				return promise;
			}
			if (argv[1] === "advance") return ran("{}");
			return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
		},
	};
	const fake = fakeRoute();
	const route = { ...fake.route, start: async () => ({ childId: CHILD_ID, sessionFile: FILE }), turnRunning: () => working };
	const timers: { ms: number; run: () => unknown }[] = [];
	const every = (ms: number, run: () => unknown) => {
		timers.push({ ms, run });
		return () => {};
	};
	const model = gatedModel();
	const options = { storeFile, model: SCRIPTED_MODEL, models: model.models, route, ports, notifier: (await fakeNotifier(storeFile)).notifier, every, ...(jobsRoot === undefined ? {} : { jobsRoot }) };
	const host = await startOversightHost(options as OversightHostOptions);
	onTestFinished(async () => {
		model.release();
		await host.harness.close(context);
	});
	await host.startTeamLead("Fix the reader queue");
	const settle = async () => {
		for (let i = 0; i < 10; i++) await setImmediate();
	};
	const of = (kind: "read" | "advance") => calls.filter((argv) => argv[0] === "priority" && argv[1] === kind);
	return {
		timers,
		of,
		running,
		/** The inputs of the orchestrator and the team lead messages of the page that hold the last response. */
		async arrived() {
			const holds = (value: string) => value.includes("x".repeat(100));
			const inputs = await waitUntil(async () => (await textsOf(host.harness, host.orchestratorId, "user")).filter(holds), (found) => found.length > 0, 5000);
			const page = (await webPageState(host, storeFile)).messages.filter((message) => message.kind === "team-lead" && holds(message.text));
			return { inputs: inputs.length, page: page.length };
		},
		stop: () => fake.stop("m1"),
		settle,
		/** One minute passes, with the lead working or not and its session file at about `length` characters. */
		async minute(state: { working: boolean; length: number }) {
			working = state.working;
			text = sessionOf(state.length);
			for (const timer of timers) if (timer.ms === 60_000) await timer.run();
			await settle();
		},
		/** The calls of one kind once there is one, or what there is after 5 seconds. */
		first: (kind: "read" | "advance") => waitUntil(async () => of(kind), (found) => found.length > 0, 5000),
	};
}

describe("the digest runs at each stop", { timeout: TIMEOUT }, () => {
	it("runs `priority advance` on the session file, with the log folder of the lead", async () => {
		const host = await open(JOBS);
		await host.stop();
		expect(await host.first("advance")).toEqual([ADVANCE]);
	});

	it("gives the stop read the same folder, so that it sees the digest", async () => {
		const host = await open(JOBS);
		await host.stop();
		const [read] = await host.first("read");
		expect(read).toContain(FILE);
		expect(read?.slice(read.indexOf("--log-dir"), read.indexOf("--log-dir") + 2)).toEqual(["--log-dir", FOLDER]);
	});

	it("gives a lead with no job folder no log folder and no digest run", async () => {
		const host = await open(undefined);
		await host.stop();
		const [read] = await host.first("read");
		await host.minute({ working: true, length: 90_000 });
		expect(read).not.toContain("--log-dir");
		expect(host.of("advance")).toEqual([]);
	});
});

describe("the digest runs while the lead works", { timeout: TIMEOUT }, () => {
	it("looks at the session file of each working lead once a minute", async () => {
		const host = await open(JOBS);
		expect(host.timers.map((timer) => timer.ms)).toContain(60_000);
		await host.minute({ working: true, length: 30_000 });
		expect(host.of("advance")).toEqual([]);
		await host.minute({ working: true, length: 45_000 });
		expect(host.of("advance")).toEqual([ADVANCE]);
		await host.minute({ working: true, length: 60_000 });
		expect(host.of("advance"), "15,000 new characters started a run").toHaveLength(1);
	});

	it("leaves a lead that does not work alone", async () => {
		const host = await open(JOBS);
		expect(host.timers.map((timer) => timer.ms)).toContain(60_000);
		await host.minute({ working: false, length: 90_000 });
		expect(host.of("advance")).toEqual([]);
	});
});

/** A stop whose digest run still works. The route does not wait for the test. */
async function stopDuringRun() {
	const host = await open(JOBS, { held: true });
	void host.stop();
	await waitUntil(async () => host.running.length, (count) => count > 0, 5000);
	await host.settle();
	return host;
}

describe("the stop read waits for the digest run", { timeout: TIMEOUT }, () => {
	it("starts `priority read` only after the run has ended", async () => {
		const host = await stopDuringRun();
		expect(host.of("advance")).toEqual([ADVANCE]);
		expect(host.of("read"), "the read started beside the digest run").toEqual([]);
		host.running[0]!.end(0);
		expect(await host.first("read")).toHaveLength(1);
	});

	it("gives the stop to the orchestrator and the page while the run still works", async () => {
		const host = await stopDuringRun();
		expect(await host.arrived()).toEqual({ inputs: 1, page: 1 });
		expect(host.of("read"), "the read started beside the digest run").toEqual([]);
	});

	it("reads after a run that fails", async () => {
		const host = await stopDuringRun();
		expect(host.of("read"), "the read started beside the digest run").toEqual([]);
		host.running[0]!.end(1);
		expect(await host.first("read")).toHaveLength(1);
	});

	it("gives the run a process timeout, and reads after a run that hangs until it", async () => {
		const host = await stopDuringRun();
		const run = host.running[0]!;
		expect(run.timeoutMs, "a hung run would hold the reading for ever").toBeGreaterThan(0);
		// Node runs a timer over 2^31 - 1 ms at once.
		expect(run.timeoutMs).toBeLessThan(2 ** 31);
		expect(host.of("read"), "the read started beside the digest run").toEqual([]);
		run.end(124);
		expect(await host.first("read")).toHaveLength(1);
	});

	it("waits also for the run that the stop adds after a run of the minute timer", async () => {
		const host = await open(JOBS, { held: true });
		void host.minute({ working: true, length: 45_000 });
		await waitUntil(async () => host.running.length, (count) => count > 0, 5000);
		void host.stop();
		await host.settle();
		expect(host.of("read")).toEqual([]);
		host.running[0]!.end(0);
		await waitUntil(async () => host.running.length, (count) => count > 1, 5000);
		await host.settle();
		expect(host.of("read"), "the read started before the run of the stop ended").toEqual([]);
		host.running[1]!.end(0);
		expect(await host.first("read")).toHaveLength(1);
	});
});

describe("no sandbox mounts the log folders", { timeout: TIMEOUT }, () => {
	it("is in no mount of a team lead or of its inspector", async () => {
		const fx = await openSandboxFixture();
		onTestFinished(() => fx.close());
		const host = join(fx.dir, "jobs", ".host");
		const lead = (await loadSandboxedTeamLeadArgv())({ ...fx.sandboxedLaunchOptions, names: [], sessionFile: fx.sessionFile, workDir: fx.workDir });
		await fx.launch(lead, fx.workDir);
		await fx.launch((await loadSandboxedInspectorArgv())(fx.sandboxedLaunchOptions, ["--version"], fx.workDir));
		const runs = await fx.bwrapCalls();
		expect(runs).toHaveLength(2);
		for (const argv of runs) {
			const touching = parseBwrap(argv).binds.filter((bind) => [bind.src, bind.dest].some((path) => isInside(path, host) || isInside(host, path)));
			expect(touching).toEqual([]);
		}
	});
});
