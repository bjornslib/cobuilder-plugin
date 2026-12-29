import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { fakeTeamLeadMachine, standInTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { markedProcesses } from "../test_support/marked_processes.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

// openrig-borrowings slice 13: each team lead is marked, a restart ends every process of the old run, and a host stop ends each process.

const TIMEOUT = 60_000;
const MARK = "PRIORITY_TEAM_LEAD";

beforeEach(() => resetOpened());
afterEach(() => void vi.useRealTimers());

/** It records its pid and its mark, reads until its input ends, and records that it ended by itself. */
const LEAD_PROGRAM = `#!/bin/sh\necho "started $$ \${${MARK}:-none}" >> "$0.log"\nwhile read -r line; do :; done\necho "clean $$" >> "$0.log"\n`;

/** A route with a narrowed launch on this machine, whose coding harness is `LEAD_PROGRAM`, and the processes beside it. */
async function openMarked() {
	const dir = await mkdtemp(join(tmpdir(), "route-stop-"));
	const vaultDir = join(dir, "vault");
	const work = join(dir, "work");
	const sessions = join(dir, "sessions");
	for (const folder of [vaultDir, work, sessions]) await mkdir(folder);
	const program = join(dir, "lead-program");
	await writeFile(program, LEAD_PROGRAM);
	await chmod(program, 0o755);
	const processes = await markedProcesses(standInTeamLeadMachine(work));
	const create = await loadCreateRpcTeamLeadRoute();
	const route = create({ machine: processes.machine, sessionDir: sessions, launch: { vaultDir, modelKeyEnv: [], envFile: join(dir, "no.env"), piPath: program } });
	const lines = async () => (await readFile(`${program}.log`, "utf8").catch(() => "")).split("\n").filter((line) => line !== "").map((line) => line.split(" "));
	/** Waits for the start of the `count`th process of the program. */
	const started = async (count: number) => {
		// 25 seconds: a busy Mac can take long to start a program that was just written.
		for (let i = 0; i < 1250; i++) {
			const found = (await lines()).filter(([what]) => what === "started").map(([, pid, mark]) => ({ pid: Number(pid), mark }));
			if (found.length >= count) return found;
			await pause(20);
		}
		throw new Error(`process ${count} did not start`);
	};
	onTestFinished(async () => {
		for (const [what, pid] of await lines()) if (what === "started") kill(Number(pid));
		await processes.close();
		await rm(dir, { recursive: true, force: true });
	});
	return { route: route as TeamLeadRoute, processes, started, lines, sessions };
}

function kill(pid: number): void {
	try {
		process.kill(pid, "SIGKILL");
	} catch {
		// it has ended
	}
}

/** The processes of this machine that a restart or a stop of lead `childId` must leave alone. Each one looks much like a process of that lead. */
async function bystanders(h: Awaited<ReturnType<typeof openMarked>>, childId: string) {
	return {
		unmarked: await h.processes.start({}),
		otherLead: await h.processes.start({ [MARK]: "team-lead-other" }),
		longerId: await h.processes.start({ [MARK]: `${childId}-2` }),
		otherName: await h.processes.start({ [`OLD_${MARK}`]: childId }),
		inValue: await h.processes.start({ NOTE: `${MARK}=${childId}` }),
	};
}

async function expectAllAlive(processes: Record<string, { alive(): boolean }>): Promise<void> {
	await pause(200);
	expect(Object.entries(processes).filter(([, one]) => !one.alive()).map(([name]) => name), "processes that are not of this lead").toEqual([]);
}

describe("the mark of a team lead", { timeout: TIMEOUT }, () => {
	it("is its own id, in the environment of the program of each lead", async () => {
		const h = await openMarked();
		const first = await h.route.start("Fix the reader");
		await h.started(1);
		const second = await h.route.start("Fix the writer");
		expect((await h.started(2)).map((one) => one.mark)).toEqual([first.childId, second.childId]);
	});
});

describe("a restart of a team lead", { timeout: TIMEOUT }, () => {
	it("kills each process of the old run, also one that ignores SIGTERM, and no other, and then starts one marked process", async () => {
		const h = await openMarked();
		const childId = "team-lead-old";
		const left = [await h.processes.start({ [MARK]: childId }), await h.processes.start({ [MARK]: childId })];
		const others = await bystanders(h, childId);
		await h.route.adopt!({ childId, task: "Fix the reader", sessionFile: join(h.sessions, `${childId}.jsonl`), secrets: [], startedAt: 1 });
		await h.route.restart(childId);
		expect(await Promise.all(left.map((one) => one.gone()))).toEqual([true, true]);
		await expectAllAlive(others);
		const [fresh, ...more] = await h.started(1);
		expect(more).toEqual([]);
		expect(fresh!.mark).toBe(childId);
		await pause(200);
		expect(() => process.kill(fresh!.pid, 0), "the new process lives").not.toThrow();
	});
});

describe("a host stop with real processes", { timeout: TIMEOUT }, () => {
	it("lets each lead end by itself, kills what a lead left, and leaves every other process", async () => {
		const h = await openMarked();
		const { childId } = await h.route.start("Fix the reader");
		const [lead] = await h.started(1);
		const straggler = await h.processes.start({ [MARK]: childId });
		const others = await bystanders(h, childId);
		expect(typeof h.route.close, "the route must have `close`").toBe("function");
		await h.route.close!();
		expect(await h.lines()).toContainEqual(["clean", String(lead!.pid)]);
		expect(await straggler.gone()).toBe(true);
		await expectAllAlive(others);
	});
});

/** A route whose processes are fakes, with two running leads. */
async function twoLeads() {
	const create = await loadCreateRpcTeamLeadRoute();
	const route = create({ machine: fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess), sessionDir: "/tmp/priority-dev/sessions" }) as TeamLeadRoute;
	await route.start("Fix the reader");
	await route.start("Fix the writer");
	const [one, two] = opened.calls.map((call) => call.process);
	expect(typeof route.close, "the route must have `close`").toBe("function");
	return { route, one: one!, two: two! };
}

/** `close` of the route, with a flag that says whether it has ended. */
function closing(route: TeamLeadRoute) {
	const state = { done: false };
	const end = route.close!().then(() => void (state.done = true));
	return { state, end };
}

describe("a host stop", { timeout: TIMEOUT }, () => {
	it("closes each input, and ends as soon as each lead has ended", async () => {
		const { route, one, two } = await twoLeads();
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const { state, end } = closing(route);
		await vi.advanceTimersByTimeAsync(0);
		expect([one.stdinClosed, two.stdinClosed]).toEqual([true, true]);
		expect([one.closed, two.closed], "no lead is killed before its time").toEqual([false, false]);
		expect(state.done).toBe(false);
		one.exit(0);
		two.exit(0);
		await vi.advanceTimersByTimeAsync(0);
		expect(state.done).toBe(true);
		await end;
	});

	it("waits 10 seconds for a lead that does not end, and then kills it", async () => {
		const { route, one, two } = await twoLeads();
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const { state, end } = closing(route);
		await vi.advanceTimersByTimeAsync(0);
		one.exit(0);
		await vi.advanceTimersByTimeAsync(9_900);
		expect(two.closed, "within the 10 seconds").toBe(false);
		expect(state.done).toBe(false);
		await vi.advanceTimersByTimeAsync(100);
		expect(two.closed).toBe(true);
		two.exit(137);
		await vi.advanceTimersByTimeAsync(0);
		expect(state.done).toBe(true);
		await end;
	});
});
