import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadChooseRoute, loadJudgeRouteRunLog, type Route } from "./test_support/route_modules.ts";

// Slice 10, the record. `probe-record.md` holds the run log of each route that the probe tried, as the lines that `describeRouteStep` writes,
// and one line `Route: R1`, `Route: R2a`, `Route: R2b`, or `Route: none`. The tests read the record as data: they judge each logged run with
// `judgeRouteRunLog`, and they check that the route that the record names is the route that `chooseRoute` gives for those runs.
// They check no wording of the prose. The blind rubric scores the prose, and it checks that the run was live.

const RECORD = join(import.meta.dirname, "probe-record.md");

const LOG_LINE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z (?:route trial started|team lead started|stop read|child reading admitted|d1 score|steer decided|steer sent|attention opened): /;

function recordText(): string {
	expect(existsSync(RECORD), "probe-record.md sits beside this test").toBe(true);
	return readFileSync(RECORD, "utf8");
}

/** The logged runs, in the order of the record: each `route trial started` line opens a run. */
function loggedRuns(text: string): string[][] {
	const runs: string[][] = [];
	for (const line of text.split("\n").map((raw) => raw.trim())) {
		if (!LOG_LINE.test(line)) continue;
		if (/^\S+ route trial started: /.test(line)) runs.push([]);
		runs.at(-1)?.push(line);
	}
	return runs;
}

describe("probe-record.md", () => {
	it("names exactly one route", () => {
		const named = recordText().match(/^Route: (R1|R2a|R2b|none)\s*$/gm) ?? [];
		expect(named).toHaveLength(1);
	});

	it("holds the run log of at least one run, and the first run is R2a", async () => {
		const judgeRouteRunLog = await loadJudgeRouteRunLog();
		const runs = loggedRuns(recordText());
		expect(runs.length).toBeGreaterThanOrEqual(1);
		expect(judgeRouteRunLog(runs[0] ?? []).route).toBe("R2a");
	});

	it("names the route that chooseRoute gives for the logged runs", async () => {
		const [judgeRouteRunLog, chooseRoute] = [await loadJudgeRouteRunLog(), await loadChooseRoute()];
		const verdicts = loggedRuns(recordText()).map((lines) => judgeRouteRunLog(lines));
		const choice = chooseRoute(verdicts.map((verdict) => ({ route: verdict.route as Route, verdict })));
		const named = /^Route: (R1|R2a|R2b|none)\s*$/m.exec(recordText())?.[1];
		expect(named).toBe(choice.route ?? "none");
	});

	it("shows the run that replaced R2a, when R2a failed a check: a later run that passed, and the route named is that run", async () => {
		const [judgeRouteRunLog, chooseRoute] = [await loadJudgeRouteRunLog(), await loadChooseRoute()];
		const verdicts = loggedRuns(recordText()).map((lines) => judgeRouteRunLog(lines));
		const first = verdicts[0];
		expect(first, "the record holds an R2a run").toBeDefined();
		if (first?.passed === false) {
			const choice = chooseRoute(verdicts.map((verdict) => ({ route: verdict.route as Route, verdict })));
			expect(verdicts.length, "R2a failed a check, so the record holds the run of another route").toBeGreaterThanOrEqual(2);
			expect(choice.route, "a route that passed replaced R2a").not.toBeNull();
			expect(choice.route).not.toBe("R2a");
		}
	});

	it("shows the D1 score on the stops of the route that it names, from a run that passed every check", async () => {
		const [judgeRouteRunLog, chooseRoute] = [await loadJudgeRouteRunLog(), await loadChooseRoute()];
		const verdicts = loggedRuns(recordText()).map((lines) => judgeRouteRunLog(lines));
		const choice = chooseRoute(verdicts.map((verdict) => ({ route: verdict.route as Route, verdict })));
		const chosen = verdicts.find((verdict) => verdict.route === choice.route);
		expect(chosen?.passed).toBe(true);
		expect(chosen?.d1ScorePresent).toBe(true);
		expect(typeof chosen?.d1Score).toBe("number");
		expect(typeof chosen?.scoreHolds).toBe("boolean");
	});
});
