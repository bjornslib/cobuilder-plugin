import { describe, expect, it } from "vitest";
import { exportOf } from "../test_support/host_modules.ts";

// Openrig slice 26: the status rule. `stopAt` is the time of the newest stop that the host read or failed to read,
// `stopFailed` says that this read failed, and `done` that the newest Reading says done. `since` of an activity is the
// time of its newest change: the start of the run, the settle, or the end of the process.
type Activity = { live: boolean; busy: boolean; since?: number };
type Facts = { activity?: Activity; stopAt?: number; stopFailed: boolean; done: boolean };
type Rule = (facts: Facts) => { status: string; since: number | null };

const rule = () => exportOf<Rule>("../team_lead_registry/team_lead_status.ts", "teamLeadStatus");

const STOP = 1_000_000;
const EARLIER = STOP - 5_000;
const LATER = STOP + 5_000;
const facts = (activity: Activity | undefined, over: Partial<Facts> = {}): Facts => ({ activity, stopAt: STOP, stopFailed: false, done: false, ...over });

describe("teamLeadStatus, each rule in order", () => {
	it("1: says unknown with no activity, also when the newest Reading says done", async () => {
		const status = await rule();
		expect(status(facts(undefined, { done: true }))).toEqual({ status: "unknown", since: null });
	});

	it("2: says working since the start of the run, also after a failed read and a done Reading", async () => {
		const status = await rule();
		expect(status(facts({ live: true, busy: true, since: LATER }, { stopFailed: true, done: true }))).toEqual({ status: "working", since: LATER });
	});

	it("never says working for a process that is gone, whatever its busy flag says", async () => {
		const status = await rule();
		expect(status(facts({ live: false, busy: true, since: LATER })).status).not.toBe("working");
	});

	it("3: says unknown when the last stop read failed, before the settle, the done, and the lost link rules", async () => {
		const status = await rule();
		for (const activity of [{ live: true, busy: false, since: LATER }, { live: false, busy: false, since: LATER }]) {
			expect(status(facts(activity, { stopFailed: true, done: true })).status).toBe("unknown");
		}
	});

	it("4: says stopped since the settle when a live lead settled after the last read stop, even with an older done Reading", async () => {
		const status = await rule();
		expect(status(facts({ live: true, busy: false, since: LATER }, { done: true }))).toEqual({ status: "stopped", since: LATER });
	});

	it("5: says done since the last stop, also when its process is gone", async () => {
		const status = await rule();
		for (const live of [true, false]) expect(status(facts({ live, busy: false, since: live ? EARLIER : LATER }, { done: true }))).toEqual({ status: "done", since: STOP });
	});

	it("6: says lost link since the end of the process, else since the last stop, also with no stop read", async () => {
		const status = await rule();
		expect(status(facts({ live: false, busy: false, since: LATER }))).toEqual({ status: "lost link", since: LATER });
		expect(status(facts({ live: false, busy: false }))).toEqual({ status: "lost link", since: STOP });
		expect(status(facts({ live: false, busy: false }, { stopAt: undefined }))).toEqual({ status: "lost link", since: null });
	});

	it("7: says unknown for a live lead with no stop read yet", async () => {
		const status = await rule();
		expect(status(facts({ live: true, busy: false }, { stopAt: undefined })).status).toBe("unknown");
		expect(status(facts({ live: true, busy: false, since: LATER }, { stopAt: undefined })).status).toBe("unknown");
	});

	it("8: else says stopped since the last stop", async () => {
		const status = await rule();
		expect(status(facts({ live: true, busy: false, since: EARLIER }))).toEqual({ status: "stopped", since: STOP });
	});
});
