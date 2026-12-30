// Slice 5, E0, "Host wiring": the host runs the digest of a lead at each stop and, while the lead works, once a minute.
//
// Contract:
//   startOversightHost takes `jobsRoot` (the jobs folder on the machine of the team leads) and `every(ms, run)`, which runs `run` each `ms` and
//   returns the cancel, as `keepAwake` has. A digest run is `priority advance SESSION_FILE --log-dir FOLDER` through `ports`, and the stop
//   read gets the same `--log-dir`. FOLDER is `<jobsRoot>/.host/digests/<childId>`. A lead with no job folder gets none.
//   Slice 10, E2: the SESSION_FILE that `priority` gets is a copy under `<jobsRoot>/.host/<childId>/`. The length check and each run read the
//   session file through the safe read, so a link or a pipe starts no run.
//   No sandbox of a team lead or of an inspector mounts that folder.
//   The stop read waits for the digest run: digest_wait.test.ts holds each run on a fake machine.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { isInside, parseBwrap } from "../test_support/bwrap_argv.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { priorityStub } from "../test_support/priority_stub.ts";
import { HAS_GNU_DD, makePipe, realPort } from "../test_support/real_machine.ts";
import { openSandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadSandboxedInspectorArgv, loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { type OversightHostOptions, startOversightHost } from "../team_lead_oversight/oversight_host.ts";

const TIMEOUT = 60_000;
/** A Pi session file of about `length` characters. */
function sessionOf(length: number): string {
	const header = { type: "session", version: 3, id: "lead-session", cwd: "/work/app" };
	const message = { type: "message", id: "m1", message: { role: "assistant", content: [{ type: "text", text: "x".repeat(length) }] } };
	return `${JSON.stringify(header)}\n${JSON.stringify(message)}\n`;
}

/** The real oversight host with one team lead, real programs on its machine, a stub `priority`, and a fake timer. */
async function open(withJobsRoot = true) {
	const dir = mkdtempSync(join(tmpdir(), "digest-wiring-"));
	const jobsRoot = join(dir, "jobs");
	const file = join(jobsRoot, CHILD_ID, "session", "lead.jsonl");
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, sessionOf(100));
	const storeFile = join(mkdtempSync(join(tmpdir(), "digest-wiring-store-")), "store.sqlite");
	const stub = priorityStub(STEERABLE_READ_OUTPUT);
	const machine = realPort({ bin: [stub.bin] });
	let working = false;
	const fake = fakeRoute();
	const route = { ...fake.route, start: async () => ({ childId: CHILD_ID, sessionFile: file }), turnRunning: () => working };
	const timers: { ms: number; run: () => unknown }[] = [];
	const every = (ms: number, run: () => unknown) => {
		timers.push({ ms, run });
		return () => {};
	};
	const model = gatedModel();
	const options = { storeFile, model: SCRIPTED_MODEL, models: model.models, route, ports: machine.port, notifier: (await fakeNotifier(storeFile)).notifier, every, ...(withJobsRoot ? { jobsRoot } : {}) };
	const host = await startOversightHost(options as OversightHostOptions);
	onTestFinished(async () => {
		model.release();
		await host.harness.close(context);
	});
	await host.startTeamLead("Fix the reader queue");
	const replace = (make: () => void) => {
		rmSync(file);
		make();
	};
	return {
		dir,
		file,
		/** The host folder of the lead, where the copies sit. */
		copies: join(jobsRoot, ".host", CHILD_ID, "/"),
		logFolder: join(jobsRoot, ".host", "digests", CHILD_ID),
		timers,
		stub,
		machine,
		stop: () => fake.stop("m1"),
		link: (target: string) => replace(() => symlinkSync(target, file)),
		pipe: () => replace(() => makePipe(file)),
		/** One minute passes, with the lead working or not. `length` rewrites the session file at about that many characters. */
		async minute(state: { working: boolean; length?: number }) {
			working = state.working;
			if (state.length !== undefined) writeFileSync(file, sessionOf(state.length));
			for (const timer of timers) if (timer.ms === 60_000) await timer.run();
		},
		/** The calls of one kind once there is one, or what there is after 8 seconds. */
		first: (kind: "read" | "advance") => waitUntil(async () => stub.calls(kind), (found) => found.length > 0, 8000),
	};
}

describe.skipIf(!HAS_GNU_DD)("the digest runs at each stop", { timeout: TIMEOUT }, () => {
	it("runs `priority advance` on a copy of the session file, with the log folder of the lead", async () => {
		const host = await open();
		await host.stop();
		const runs = await host.first("advance");
		expect(runs).toEqual([["advance", expect.any(String), "--log-dir", host.logFolder]]);
		expect(runs[0]?.[1]?.startsWith(host.copies), runs[0]?.[1]).toBe(true);
	});

	it("gives the stop read the same folder, so that it sees the digest", async () => {
		const host = await open();
		await host.stop();
		const [read] = await host.first("read");
		expect(read?.slice(2)).toEqual(["--log-dir", host.logFolder]);
	});

	it("gives a lead with no job folder no log folder and no digest run", async () => {
		const host = await open(false);
		await host.stop();
		const [read] = await host.first("read");
		await host.minute({ working: true, length: 90_000 });
		expect(read).not.toContain("--log-dir");
		expect(host.stub.calls("advance")).toEqual([]);
	});
});

describe.skipIf(!HAS_GNU_DD)("the two readers of a stop", { timeout: TIMEOUT }, () => {
	it("open the host copy, never the file of the team lead, and a linked session file starts neither on its target", async () => {
		const host = await open();
		await host.stop();
		const [run] = await host.first("advance");
		const [read] = await host.first("read");
		const copy = join(host.copies, "lead.jsonl");
		expect([run?.[1], read?.[1]]).toEqual([copy, copy]);

		const target = join(host.dir, "host-file");
		writeFileSync(target, `SECRET-OF-THE-HOST ${sessionOf(90_000)}`);
		host.link(target);
		await host.stop().catch(() => {});
		// The look of the minute joins a run of the stop that still works, so no run is left after it.
		await host.minute({ working: true });
		await new Promise((resolve) => setTimeout(resolve, 1500));
		expect(host.stub.calls("advance")).toHaveLength(1);
		expect(host.stub.calls("read")).toHaveLength(1);
		expect(host.stub.seen()).not.toContain("SECRET-OF-THE-HOST");
	});
});

describe.skipIf(!HAS_GNU_DD)("the digest runs while the lead works", { timeout: TIMEOUT }, () => {
	it("looks at the session file of each working lead once a minute, and copies it new for each run", async () => {
		const host = await open();
		expect(host.timers.map((timer) => timer.ms)).toContain(60_000);
		await host.minute({ working: true, length: 30_000 });
		expect(host.stub.calls("advance")).toEqual([]);
		await host.minute({ working: true, length: 45_000 });
		expect(host.stub.calls("advance")).toHaveLength(1);
		await host.minute({ working: true, length: 60_000 });
		expect(host.stub.calls("advance"), "15,000 new characters started a run").toHaveLength(1);
		await host.minute({ working: true, length: 90_000 });
		const runs = host.stub.calls("advance");
		expect(runs).toHaveLength(2);
		for (const run of runs) {
			expect(run[1]?.startsWith(host.copies), run[1]).toBe(true);
			expect(run.slice(2)).toEqual(["--log-dir", host.logFolder]);
		}
		expect(host.stub.seen(), "the second run got an old copy").toContain("x".repeat(90_000));
	});

	it("leaves a lead that does not work alone", async () => {
		const host = await open();
		expect(host.timers.map((timer) => timer.ms)).toContain(60_000);
		await host.minute({ working: false, length: 90_000 });
		expect(host.stub.calls("advance")).toEqual([]);
	});

	it("starts no run for a session file that is a link, however long its target is", async () => {
		const host = await open();
		await host.minute({ working: true, length: 45_000 });
		const target = join(host.dir, "host-file");
		writeFileSync(target, `SECRET-OF-THE-HOST ${"s".repeat(200_000)}`);
		host.link(target);
		await host.minute({ working: true });
		expect(host.stub.calls("advance")).toHaveLength(1);
		expect(host.stub.seen()).not.toContain("SECRET-OF-THE-HOST");
	});

	it("does not wait on a session file that is a pipe", async () => {
		const host = await open();
		host.pipe();
		await host.minute({ working: true });
		expect(host.stub.calls("advance")).toEqual([]);
		expect(host.machine.timedOut).toEqual([]);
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
			// A mount over a parent folder of the logs, as the own /tmp of a lead, hides them. Only its source could show them.
			const touching = parseBwrap(argv).binds.filter((bind) => isInside(bind.src, host) || isInside(host, bind.src) || isInside(bind.dest, host));
			expect(touching).toEqual([]);
		}
	});
});
