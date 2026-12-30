import { describe, expect, it } from "vitest";
import { type SilentFacts, silentLeads } from "./silent_stop.ts";

const NOW = 1_700_000_000_000;
const MINUTE = 60_000;

/** A team lead that stopped 30 minutes ago and waits for nothing that the host knows. */
const silent = (changes: Partial<SilentFacts> = {}): SilentFacts => ({
	childId: "team-lead-7",
	idleSince: NOW - 30 * MINUTE,
	live: true,
	ended: false,
	turnRunning: false,
	done: false,
	checking: false,
	reported: false,
	...changes,
});

const none = new Set<string>();

describe("silentLeads", () => {
	it("names each lead that is idle for 30 minutes, and keeps their order", () => {
		const leads = [silent(), silent({ childId: "team-lead-8", idleSince: NOW - 90 * MINUTE })];
		expect(silentLeads(leads, none, NOW)).toEqual(["team-lead-7", "team-lead-8"]);
	});

	it("names no lead that is idle for less than 30 minutes", () => {
		expect(silentLeads([silent({ idleSince: NOW - 30 * MINUTE + 1 })], none, NOW)).toEqual([]);
	});

	it.each([
		["that has no stop", { idleSince: undefined }],
		["that did not stop in this host run", { live: false }],
		["whose process ended", { ended: true }],
		["whose turn runs", { turnRunning: true }],
		["whose job is done", { done: true }],
		["whose check runs", { checking: true }],
		["whose stop is reported", { reported: true }],
	])("names no lead %s", (_case, changes) => {
		expect(silentLeads([silent(changes), silent({ childId: "team-lead-8" })], none, NOW)).toEqual(["team-lead-8"]);
	});

	it("names no lead with an open item", () => {
		expect(silentLeads([silent(), silent({ childId: "team-lead-8" })], new Set(["team-lead-7"]), NOW)).toEqual(["team-lead-8"]);
	});
});
