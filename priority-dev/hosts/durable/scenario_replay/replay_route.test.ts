import { describe, expect, it, vi } from "vitest";
import { loadReplayRoute } from "../test_support/replay_modules.ts";

// Slice 32, E11: the route of a replay gives the team leads that the recording holds, in the order of its stops. It starts no process and no machine:
// a start gives the next recorded childId, a steer is kept, and a stop handler is never called, because the replay admits each stop itself.

describe("replayRoute, the team leads of a recording", () => {
	it("starts the recorded childIds in order, with the session file replay", async () => {
		const replayRoute = await loadReplayRoute();
		const { route } = replayRoute(["team-lead-7", "team-lead-8"]);
		expect(await route.start("first task")).toEqual({ childId: "team-lead-7", sessionFile: "replay" });
		expect(await route.start("second task")).toEqual({ childId: "team-lead-8", sessionFile: "replay" });
	});

	it("throws when the orchestrator starts more team leads than the recording has", async () => {
		const replayRoute = await loadReplayRoute();
		const { route } = replayRoute(["team-lead-7"]);
		await route.start("first task");
		await expect(route.start("second task")).rejects.toThrow(/team lead/);
	});

	it("keeps the task of each start in started, including the start that throws", async () => {
		const replayRoute = await loadReplayRoute();
		const replay = replayRoute(["team-lead-7"]);
		await replay.route.start("first task");
		await expect(replay.route.start("second task")).rejects.toThrow();
		expect(replay.started).toEqual(["first task", "second task"]);
	});

	it("throws on the first start when the recording holds no team lead", async () => {
		const replayRoute = await loadReplayRoute();
		const { route } = replayRoute([]);
		await expect(route.start("only task")).rejects.toThrow(/team lead/);
	});

	it("keeps each steer, and answers queued", async () => {
		const replayRoute = await loadReplayRoute();
		const replay = replayRoute(["team-lead-7"]);
		await expect(replay.route.steer("team-lead-7", "Run the tests again.")).resolves.toBe("queued");
		expect(replay.steers).toEqual([{ childId: "team-lead-7", text: "Run the tests again." }]);
	});

	it("never calls the stop handler, and restart changes nothing", async () => {
		const replayRoute = await loadReplayRoute();
		const replay = replayRoute(["team-lead-7"]);
		const handler = vi.fn(async () => {});
		replay.route.onStop(handler);
		await replay.route.start("only task");
		await expect(replay.route.restart("team-lead-7")).resolves.toBeUndefined();
		expect(handler).not.toHaveBeenCalled();
		expect(replay.steers).toEqual([]);
	});
});
