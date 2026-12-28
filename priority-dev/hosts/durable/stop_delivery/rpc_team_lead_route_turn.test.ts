import { beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { AGENT_SETTLED, AGENT_STARTED } from "../test_support/keep_awake_scene.ts";
import { createRpcTeamLeadRoute } from "./rpc_team_lead_route.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

// Slice 37 of priority-dev-board: the route tracks a turn in progress from the harness signals, and a process exit ends it.

beforeEach(() => resetOpened());

async function started() {
	const route = createRpcTeamLeadRoute({ machine: fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess), sessionDir: "/tmp/priority-dev/sessions", codingHarness: piHarness });
	route.onStop(async () => {});
	const { childId } = await route.start("Fix the reader");
	const turnRunning = (id = childId) => {
		const tracked = route as TeamLeadRoute & { turnRunning?(childId: string): boolean };
		expect(typeof tracked.turnRunning, "the route must say whether a turn is in progress with `turnRunning`").toBe("function");
		return tracked.turnRunning!(id);
	};
	return { route, childId, turnRunning, process: opened.calls[0]!.process };
}

describe("turnRunning", () => {
	it("is false before the harness starts a run, and for an unknown team lead", async () => {
		const { turnRunning } = await started();
		expect(turnRunning()).toBe(false);
		expect(turnRunning("team-lead-unknown")).toBe(false);
	});

	it("is true from run_started until stopped", async () => {
		const { turnRunning, process } = await started();
		process.emitStdout(AGENT_STARTED);
		expect(turnRunning()).toBe(true);
		process.emitStdout(AGENT_SETTLED);
		expect(turnRunning()).toBe(false);
	});

	it("is false after the process exits in the middle of a turn", async () => {
		const { turnRunning, process } = await started();
		process.emitStdout(AGENT_STARTED);
		process.exit(1);
		await process.exited;
		expect(turnRunning()).toBe(false);
	});

	it("is false after a restart in the middle of a turn, and ignores the replaced process", async () => {
		const { route, childId, turnRunning, process } = await started();
		process.emitStdout(AGENT_STARTED);
		await route.restart(childId);
		expect(turnRunning()).toBe(false);
		process.emitStdout(AGENT_STARTED);
		expect(turnRunning()).toBe(false);
		opened.calls[1]!.process.emitStdout(AGENT_STARTED);
		expect(turnRunning()).toBe(true);
	});
});
