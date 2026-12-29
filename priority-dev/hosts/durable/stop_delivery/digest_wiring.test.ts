// Slice 5, E0, "Host wiring": the host runs the digest of a lead at each stop and, while the lead works, once a minute.
//
// Contract:
//   startOversightHost takes `jobsRoot` (the jobs folder on the machine of the team leads) and `every(ms, run)`, which runs `run` each `ms` and
//   returns the cancel, as `keepAwake` has. A digest run is `priority advance SESSION_FILE --log-dir FOLDER` through `ports`, and the stop
//   read gets the same `--log-dir`. FOLDER is `<jobsRoot>/.host/digests/<childId>`. A lead with no job folder gets none.
//   No sandbox of a team lead or of an inspector mounts that folder.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { isInside, parseBwrap } from "../test_support/bwrap_argv.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { openSandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadSandboxedInspectorArgv, loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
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

/** The real oversight host with one team lead, on a fake machine and a fake timer. */
async function open(jobsRoot: string | undefined) {
	const storeFile = join(mkdtempSync(join(tmpdir(), "digest-wiring-")), "store.sqlite");
	const calls: string[][] = [];
	let text = sessionOf(100);
	let working = false;
	const ports: ProcessPort = {
		async run(argv) {
			calls.push(argv);
			const ran = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" });
			if (argv[0] === "cat") return ran(text);
			if (argv[0] === "wc") return ran(`${text.length} ${argv.at(-1)}\n`);
			if (argv[0] === "stat") return ran(`${text.length}\n`);
			if (argv[1] === "read") return ran(JSON.stringify(STEERABLE_READ_OUTPUT));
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
