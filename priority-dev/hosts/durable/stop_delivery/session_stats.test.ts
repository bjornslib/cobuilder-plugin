import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { AGENT_SETTLED, AGENT_STARTED } from "../test_support/keep_awake_scene.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";
import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";
import { createRpcTeamLeadRoute } from "./rpc_team_lead_route.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

// Openrig slice 26: the real route says what each team lead process does, and asks it for its figures.

type Activity = { live: boolean; busy: boolean; since?: number; text?: string };
type Stats = { percent: number | null; window: number | null; cost: number | null };
type Route = TeamLeadRoute & { activity?(childId: string): Activity | undefined; stats?(childId: string): Promise<Stats | null> };

const T0 = 1_790_000_000_000;
const STATS_LINE = '{"type":"get_session_stats"}\n';
const answer = (data: object) => `${JSON.stringify({ type: "response", command: "get_session_stats", success: true, data })}\n`;
const figures = (percent: number, cost: number) => answer({ cost, contextUsage: { tokens: 1000, contextWindow: 200_000, percent } });

beforeEach(() => {
	resetOpened();
	vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
	vi.setSystemTime(T0);
});
afterEach(() => vi.useRealTimers());

function newRoute(machine: TeamLeadMachine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess)) {
	const route: Route = createRpcTeamLeadRoute({ machine, sessionDir: "/tmp/priority-dev/sessions", codingHarness: piHarness });
	route.onStop(async () => {});
	return route;
}

async function started(route: Route = newRoute()) {
	const { childId } = await route.start("Fix the reader");
	const process = opened.calls.at(-1)!.process;
	const activity = (id = childId) => {
		expect(typeof route.activity, "the route must say what the lead does with `activity`").toBe("function");
		return route.activity!(id);
	};
	const ask = (id = childId) => {
		expect(typeof route.stats, "the route must give the figures with `stats`").toBe("function");
		return route.stats!(id);
	};
	return { route, childId, process, activity, ask };
}

/** Real time passes for the writes of the route, with the fake clock left where it is. */
async function written(process: { written: string[] }, count: number): Promise<void> {
	for (let round = 0; round < 100 && process.written.filter((line) => line === STATS_LINE).length < count; round++) await new Promise((resolve) => setImmediate(resolve));
	expect(process.written.filter((line) => line === STATS_LINE)).toHaveLength(count);
}

/** The value of `promise`, or "pending" when it has not settled after the microtasks ran. */
const now = <T>(promise: Promise<T>) => Promise.race([promise, new Promise<"pending">((resolve) => setImmediate(() => resolve("pending")))]);
const unknown = (stats: Stats | null) => [stats?.percent ?? null, stats?.cost ?? null];

describe("activity of the real route", () => {
	it("knows nothing of a team lead that it does not have", async () => {
		const { activity } = await started();
		expect(activity("team-lead-other")).toBeUndefined();
	});

	it("is live and not busy before the first run, then busy since the start of the run, then idle since its settle", async () => {
		const { activity, process } = await started();
		expect(activity()).toMatchObject({ live: true, busy: false });
		vi.setSystemTime(T0 + 1_000);
		process.emitStdout(AGENT_STARTED);
		expect(activity()).toMatchObject({ live: true, busy: true, since: T0 + 1_000 });
		vi.setSystemTime(T0 + 9_000);
		process.emitStdout(AGENT_SETTLED);
		expect(activity()).toMatchObject({ live: true, busy: false, since: T0 + 9_000 });
	});

	it("says at once that a process that is gone is not live and not busy, since its end", async () => {
		const { activity, process } = await started();
		process.emitStdout(AGENT_STARTED);
		vi.setSystemTime(T0 + 4_000);
		process.exit(1);
		await process.exited;
		expect(activity()).toMatchObject({ live: false, busy: false, since: T0 + 4_000 });
	});

	it("says not live when the link to the machine breaks, so the exit of the process fails", async () => {
		const link = Promise.withResolvers<number>();
		const machine = fakeTeamLeadMachine("/work/box", {}, async (connection, options) => ({ ...(await fakeOpenProcess(connection, options)), exited: link.promise }));
		const { activity, process } = await started(newRoute(machine));
		process.emitStdout(AGENT_STARTED);
		expect(activity()).toMatchObject({ live: true, busy: true });
		link.reject(new Error("ssh: connection lost"));
		await link.promise.catch(() => {});
		await new Promise((resolve) => setImmediate(resolve));
		expect(activity()).toMatchObject({ live: false, busy: false });
	});

	it("says not live for an adopted team lead, and live again after its restart", async () => {
		const route = newRoute();
		await route.adopt!({ childId: "team-lead-old", task: "Fix", sessionFile: "/tmp/priority-dev/sessions/old.jsonl", secrets: [], startedAt: 1, model: undefined });
		expect(typeof route.activity).toBe("function");
		expect(route.activity!("team-lead-old")).toMatchObject({ live: false, busy: false });
		await route.restart("team-lead-old");
		expect(route.activity!("team-lead-old")).toMatchObject({ live: true, busy: false });
	});
});

describe("stats of the real route", () => {
	it("asks the process with one stats line and gives the figures of its answer", async () => {
		const { ask, process } = await started();
		const asked = ask();
		await written(process, 1);
		process.emitStdout(figures(42, 0.37));
		await expect(asked).resolves.toEqual({ percent: 42, window: 200_000, cost: 0.37 });
	});

	it("gives each of two team leads its own figures", async () => {
		const route = newRoute();
		const one = await started(route);
		const two = await started(route);
		const [first, second] = [one.ask(), two.ask()];
		await written(one.process, 1);
		await written(two.process, 1);
		two.process.emitStdout(figures(7, 0.07));
		one.process.emitStdout(figures(91, 0.91));
		await expect(first).resolves.toMatchObject({ percent: 91, cost: 0.91 });
		await expect(second).resolves.toMatchObject({ percent: 7, cost: 0.07 });
	});

	it("gives no figure for a refused request, and does not take the answer to another command", async () => {
		const { ask, process } = await started();
		const asked = ask();
		await written(process, 1);
		process.emitStdout('{"type":"response","command":"prompt","success":true,"data":{"disposition":"queued"}}\n');
		expect(await now(asked)).toBe("pending");
		process.emitStdout('{"type":"response","command":"get_session_stats","success":false,"error":"Unknown command"}\n');
		expect(unknown(await asked)).toEqual([null, null]);
	});

	it("gives no figure for a process that is gone, and writes it nothing", async () => {
		const { ask, process } = await started();
		process.exit(1);
		await process.exited;
		expect(unknown(await ask())).toEqual([null, null]);
		expect(process.written).not.toContain(STATS_LINE);
	});

	it("ends a request with no figure when the process exits before its answer", async () => {
		const { ask, process } = await started();
		const asked = ask();
		await written(process, 1);
		process.exit(1);
		await process.exited;
		const value = await now(asked);
		expect(value).not.toBe("pending");
		expect(unknown(value as Stats | null)).toEqual([null, null]);
	});

	it("ends a request with no figure when the harness never answers", async () => {
		const { ask, process } = await started();
		const asked = ask();
		await written(process, 1);
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		const value = await now(asked);
		expect(value).not.toBe("pending");
		expect(unknown(value as Stats | null)).toEqual([null, null]);
	});

	it("ends a request with no figure at a restart, and never takes the answer of the replaced process", async () => {
		const { route, childId, ask, process } = await started();
		const old = ask();
		await written(process, 1);
		await route.restart(childId);
		expect(unknown(await old)).toEqual([null, null]);
		const next = ask();
		const restarted = opened.calls.at(-1)!.process;
		await written(restarted, 1);
		process.emitStdout(figures(99, 9.9));
		expect(await now(next)).toBe("pending");
		restarted.emitStdout(figures(3, 0.03));
		await expect(next).resolves.toMatchObject({ percent: 3, cost: 0.03 });
	});
});
