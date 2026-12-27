import { describe, expect, it } from "vitest";
import { exportOf } from "../test_support/host_modules.ts";
import { type AwakeLimits, HOUR, MINUTE, type WorkSigns } from "../test_support/keep_awake_scene.ts";

// Slice 37 of priority-dev-board: the sleep rule of ADR-0057 as a pure function. Each limit is exclusive: "less than".

const load = () => exportOf<(signs: WorkSigns, now: number, limits: AwakeLimits) => boolean>("../keep_awake/must_stay_awake.ts", "mustStayAwake");

const NOW = 1_700_000_000_000;
const LIMITS: AwakeLimits = { afterWorkMs: 2 * HOUR, whileWaitingMs: 8 * HOUR };
/** Nothing runs, nothing waits, and the last work is long ago. */
const IDLE: WorkSigns = { turnRunning: false, orchestratorBusy: false, lastWorkAt: NOW - 100 * HOUR };

const stays = async (signs: Partial<WorkSigns>, limits = LIMITS) => (await load())({ ...IDLE, ...signs }, NOW, limits);

describe("mustStayAwake", () => {
	it("is false for an idle team with old work", async () => {
		expect(await stays({})).toBe(false);
	});

	it("is true while a team lead has a turn in progress, however old the last work is", async () => {
		expect(await stays({ turnRunning: true })).toBe(true);
	});

	it("is true while the orchestrator has work", async () => {
		expect(await stays({ orchestratorBusy: true })).toBe(true);
	});

	it("is true for work just under the after-work limit, and false at it and past it", async () => {
		expect(await stays({ lastWorkAt: NOW - 2 * HOUR + 1 })).toBe(true);
		expect(await stays({ lastWorkAt: NOW - 2 * HOUR })).toBe(false);
		expect(await stays({ lastWorkAt: NOW - 2 * HOUR - MINUTE })).toBe(false);
	});

	it("is true for a wait just under the waiting limit, and false at it and past it", async () => {
		expect(await stays({ newestWaitSince: NOW - 8 * HOUR + 1 })).toBe(true);
		expect(await stays({ newestWaitSince: NOW - 8 * HOUR })).toBe(false);
		expect(await stays({ newestWaitSince: NOW - 8 * HOUR - MINUTE })).toBe(false);
	});

	it("takes both limits from its argument", async () => {
		const limits = { afterWorkMs: 5 * MINUTE, whileWaitingMs: 10 * MINUTE };
		expect(await stays({ lastWorkAt: NOW - 5 * MINUTE + 1 }, limits)).toBe(true);
		expect(await stays({ lastWorkAt: NOW - 5 * MINUTE }, limits)).toBe(false);
		expect(await stays({ newestWaitSince: NOW - 10 * MINUTE + 1 }, limits)).toBe(true);
		expect(await stays({ newestWaitSince: NOW - 10 * MINUTE }, limits)).toBe(false);
	});
});
