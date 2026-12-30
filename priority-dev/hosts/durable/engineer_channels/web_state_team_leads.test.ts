import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { createRpcTeamLeadRoute } from "../stop_delivery/rpc_team_lead_route.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { startOversightHost, type OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { AGENT_SETTLED, AGENT_STARTED } from "../test_support/keep_awake_scene.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort, READ_OUTPUT } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, TOKEN, TOKEN_NAME, VAULT_DIR, VAULT_FILES } from "../test_support/secret_sharing_modules.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { CHILD_ID, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { webPageState } from "./web_page_state.ts";

// Openrig slice 26: the row of each team lead in GET /api/state, on the real oversight host.

type Row = { id: string; status: string; since: number | null; line?: string; contextPercent: number | null; cost: number | null; openItems: number; reading?: { state: string } };

const T = 1_790_000_000_000;
let dir: string;
let storeFile: string;
const hosts: OversightHost[] = [];

beforeEach(async () => {
	resetOpened();
	dir = await mkdtemp(join(tmpdir(), "web-state-leads-"));
	storeFile = join(dir, "store.sqlite");
});
afterEach(async () => {
	for (const host of hosts.splice(0)) await host.harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openHost(route: TeamLeadRoute, ports: ProcessPort, clock: () => number, secrets = false) {
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: steeringModel(() => undefined).models,
		route,
		ports,
		now: clock,
		notifier: (await fakeNotifier(storeFile)).notifier,
		...(secrets ? { secrets: { vaultDir: VAULT_DIR, redactor: (await loadCreateRedactor())({ env: {} }) } } : {}),
	} as Parameters<typeof startOversightHost>[0]);
	hosts.push(host);
	return host;
}

/** The host ends as a killed one does: the store closes, and nothing tells the processes of the leads. */
async function close(host: OversightHost) {
	hosts.splice(hosts.indexOf(host), 1);
	await host.harness.close(context);
}

const rowsOf = async (host: OversightHost) => (await webPageState(host, storeFile)).teamLeads as unknown as Row[];
const rowOf = async (host: OversightHost) => (await rowsOf(host))[0]!;
const rowWith = (host: OversightHost, holds: (row: Row) => boolean) => waitUntil(() => rowOf(host), holds);
const readDone = (row: Row) => row.reading?.state === "read";

/** One host on a fake route with one started team lead. `said` is the last response at its stop `m5`. */
async function scene(options: { output?: object; said?: string; secrets?: boolean } = {}) {
	const files = { ...VAULT_FILES, [TEAM_LEAD_FILE]: sessionTextAt([messageLine("m5", "m4", "assistant", [{ type: "text", text: options.said ?? "Done." }])]) };
	const { port, calls } = fakeProcessPort(files, { ...(options.output ?? READ_OUTPUT), leaf_id: "m5" });
	const fake = fakeRoute();
	const clock = { at: T };
	const host = await openHost(fake.route, port, () => clock.at, options.secrets);
	await host.startTeamLead(options.secrets ? `Fix the reader queue with secret:${TOKEN_NAME}` : "Fix the reader queue");
	const stop = async () => {
		await fake.stop("m5");
		return rowWith(host, readDone);
	};
	return { host, fake, calls, clock, stop };
}

describe("the state of a team lead", () => {
	it("is unknown when the route knows no activity, also after a done stop", async () => {
		const s = await scene({ output: STEERABLE_READ_OUTPUT });
		await s.stop();
		expect(await rowOf(s.host)).toMatchObject({ status: "unknown", since: null });
	});

	it("is working since the start of the run of the route", async () => {
		const s = await scene();
		s.fake.says(CHILD_ID, { live: true, busy: true, since: T - 7_000 });
		expect(await rowOf(s.host)).toMatchObject({ status: "working", since: T - 7_000 });
	});

	it("is stopped since the stop, and done when the newest Reading says done", async () => {
		const open = await scene();
		open.fake.says(CHILD_ID, { live: true, busy: false, since: T });
		await open.stop();
		expect(await rowOf(open.host)).toMatchObject({ status: "stopped", since: T });
	});

	it("is done when the newest Reading says done", async () => {
		const s = await scene({ output: STEERABLE_READ_OUTPUT });
		s.fake.says(CHILD_ID, { live: true, busy: false, since: T });
		await s.stop();
		expect(await rowOf(s.host)).toMatchObject({ status: "done", since: T });
	});

	it("is unknown when the last stop read failed, though the newest before it said done", async () => {
		const s = await scene({ output: STEERABLE_READ_OUTPUT });
		s.fake.says(CHILD_ID, { live: true, busy: false, since: T });
		await s.stop();
		await s.fake.unreadStop("ssh: connection refused");
		expect(await rowWith(s.host, (row) => row.status !== "done")).toMatchObject({ status: "unknown" });
	});

	it("keeps its true state beside its open items", async () => {
		const s = await scene({ output: STEERABLE_READ_OUTPUT });
		await s.stop();
		s.fake.says(CHILD_ID, { live: false, busy: false, since: T + 1 });
		expect((await rowOf(s.host)).status).toBe("done");
	});
});

describe("the one line", () => {
	it("is absent before the first stop", async () => {
		const s = await scene();
		expect((await rowOf(s.host)).line || "").toBe("");
	});

	it("is the first line of the last response at the newest stop", async () => {
		const s = await scene({ said: "I merged the reader fix.\nThe details follow." });
		const row = await s.stop();
		expect(row.line).toBe("I merged the reader fix.");
	});

	it("is the newest text of the route when it gives one, redacted before the cut at 160 characters", async () => {
		const s = await scene({ secrets: true });
		s.fake.says(CHILD_ID, { live: true, busy: true, since: T, text: `${"x".repeat(150)}${TOKEN}${"y".repeat(100)}\nsecond line` });
		const line = (await rowOf(s.host)).line!;
		expect(line.startsWith("x".repeat(150))).toBe(true);
		expect(line.length).toBeLessThanOrEqual(160);
		expect(line).not.toContain(TOKEN.slice(0, 8));
		expect(line).not.toContain("second line");
	});

	it("is cut at 160 characters", async () => {
		const s = await scene();
		s.fake.says(CHILD_ID, { live: true, busy: true, since: T, text: "z".repeat(500) });
		expect((await rowOf(s.host)).line).toBe("z".repeat(160));
	});
});

describe("context and cost", () => {
	it("are null, not 0, before the first stop", async () => {
		const s = await scene();
		expect(await rowOf(s.host)).toMatchObject({ contextPercent: null, cost: null });
	});

	it("are the figures of the newest stop, and a state read starts no command and asks nothing", async () => {
		const s = await scene();
		s.fake.figures(CHILD_ID, { percent: 42, window: 200_000, cost: 0.37 });
		await s.stop();
		await rowWith(s.host, (row) => row.cost === 0.37);
		const asked = s.fake.statsAsked.length;
		expect(asked).toBeGreaterThan(0);
		const runs = s.calls.length;
		for (let at = 0; at < 3; at++) expect(await rowOf(s.host)).toMatchObject({ contextPercent: 42, cost: 0.37 });
		expect(s.fake.statsAsked).toHaveLength(asked);
		expect(s.calls).toHaveLength(runs);
	});

	it("keep a true 0, and keep an unknown one null beside a known one", async () => {
		const s = await scene();
		s.fake.figures(CHILD_ID, { percent: null, window: 200_000, cost: 0 });
		await s.stop();
		expect(await rowWith(s.host, (row) => row.cost === 0)).toMatchObject({ contextPercent: null, cost: 0 });
	});

	it("are null after the harness refuses the request of a later stop", async () => {
		const s = await scene();
		s.fake.figures(CHILD_ID, { percent: 42, window: 200_000, cost: 0.37 });
		await s.stop();
		await rowWith(s.host, (row) => row.cost === 0.37);
		s.fake.figures(CHILD_ID, null);
		await s.fake.stop("m5");
		expect(await rowWith(s.host, (row) => row.cost === null)).toMatchObject({ contextPercent: null, cost: null });
	});

	it.each([
		["fails", () => Promise.reject(new Error("the pipe is closed"))],
		["never answers", () => new Promise<null>(() => {})],
	])("hold no stop back when the request %s", async (_name, request) => {
		const s = await scene();
		(s.fake.route as TeamLeadRoute & { stats: () => Promise<null> }).stats = request;
		const row = await s.stop();
		expect(row).toMatchObject({ contextPercent: null, cost: null, reading: { state: "read" } });
	});
});

describe("after a host restart, on the real route", () => {
	/** A host on the real route and the fake machine. `files` gets the session of each lead, for the reader of the host. */
	async function realHost(files: Record<string, string>, output: object, clock: () => number) {
		const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
			run: async (argv) => (sessionReadOf(argv) === undefined ? undefined : { exitCode: 0, stdout: sessionTextAt(), stderr: "" }),
		});
		const route = createRpcTeamLeadRoute({ machine, codingHarness: piHarness, sessionDir: "/tmp/priority-dev/sessions" });
		const host = await openHost(route, fakeProcessPort(files, { ...output, leaf_id: "m4" }).port, clock);
		return { host };
	}

	async function restarted(output: object, run: (process: (typeof opened.calls)[number]["process"], host: OversightHost) => Promise<void>) {
		const files: Record<string, string> = {};
		const first = await realHost(files, output, () => T);
		const { sessionFile } = await first.host.startTeamLead("Fix the reader queue");
		files[sessionFile] = sessionTextAt();
		await run(opened.calls[0]!.process, first.host);
		await close(first.host);
		return (await realHost(files, output, () => T + 3_600_000)).host;
	}

	const stopped = async (process: (typeof opened.calls)[number]["process"], host: OversightHost) => {
		process.emitStdout(AGENT_STARTED);
		process.emitStdout(AGENT_SETTLED);
		await rowWith(host, readDone);
	};

	it("says lost link since the last stop, at the first read, for a lead that is not done", async () => {
		const host = await restarted(READ_OUTPUT, stopped);
		expect(await rowOf(host)).toMatchObject({ status: "lost link", since: T });
	});

	it("says done at the first read for a done lead", async () => {
		const host = await restarted(STEERABLE_READ_OUTPUT, stopped);
		expect(await rowOf(host)).toMatchObject({ status: "done" });
	});

	it("does not say working for a lead that was in a run", async () => {
		const host = await restarted(READ_OUTPUT, async (process, first) => {
			process.emitStdout(AGENT_STARTED);
			expect((await rowOf(first)).status).toBe("working");
		});
		expect((await rowOf(host)).status).toBe("lost link");
	});
});
