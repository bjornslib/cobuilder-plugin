import { describe, expect, it } from "vitest";
import {
	admitted,
	allowed,
	asked,
	attention,
	CHILD,
	d1,
	denied,
	loadChooseRoute,
	loadDescribeRouteStep,
	loadJudgeRouteRunLog,
	logLines,
	passingRun,
	REQUEST_ID,
	ROUTE_CHECKS,
	type RouteRunVerdict,
	SESSION_FILE,
	sent,
	started,
	stopRead,
} from "./test_support/route_modules.ts";

// Slice 10, the pure part of the route probe. The live run is `route_trial_run.ts` run as a program; this module is also free of side effects on import.
// `describeRouteStep` writes one run log line for one step, and `judgeRouteRunLog` reads the lines back (one grammar, one writer).
// `chooseRoute` names the route from the verdicts of the runs: R2a first, and R1 or R2b only when R2a failed a check.

const judge = async (steps: Parameters<typeof logLines>[0]): Promise<RouteRunVerdict> => (await loadJudgeRouteRunLog())(await logLines(steps));

describe("describeRouteStep, the grammar of the run log", () => {
	it("writes the exact line of each step", async () => {
		const describeRouteStep = await loadDescribeRouteStep();
		expect(started("R2a").map(describeRouteStep)).toEqual([
			"route trial started: route=R2a machine=lightning model=ollama/glm-5.4",
			`team lead started: childId=${CHILD} session=${SESSION_FILE}`,
		]);
		expect(describeRouteStep(stopRead)).toBe(`stop read: childId=${CHILD} leaf=m4 readingHash=hash-1`);
		expect(describeRouteStep(admitted)).toBe(`child reading admitted: requestId=${REQUEST_ID}`);
		expect(describeRouteStep(d1)).toBe("d1 score: dialect=pi score=0.497 stops=37 score_holds=false");
		expect(describeRouteStep(allowed)).toBe("steer decided: verdict=ALLOW rule=steer-d1-continue actionHash=act-1");
		expect(describeRouteStep(sent())).toBe(`steer sent: childId=${CHILD} actionHash=act-1`);
		expect(describeRouteStep(attention("DENY", "act-3"))).toBe("attention opened: level=N1 verdict=DENY actionHash=act-3");
	});

	it("writes `none` for a D1 score that does not exist for the dialect", async () => {
		const describeRouteStep = await loadDescribeRouteStep();
		expect(describeRouteStep({ kind: "d1_score", dialect: "durable", score: null, stops: null, scoreHolds: false })).toBe("d1 score: dialect=durable score=none stops=none score_holds=false");
	});
});

describe("judgeRouteRunLog, the verdict of one route trial", () => {
	it("passes a run that started, read a stop, admitted it once, scored D1, and sent an ALLOW steer once", async () => {
		expect(await judge(passingRun())).toEqual({
			route: "R2a",
			started: true,
			stopRead: true,
			readingAdmittedOnce: true,
			d1ScorePresent: true,
			d1Score: 0.497,
			scoreHolds: false,
			steerDecided: true,
			steerHandled: true,
			steerVerdict: "ALLOW",
			failedChecks: [],
			passed: true,
		});
	});

	it("passes a run whose steer was ASK: no steer sent, one attention item opened", async () => {
		const verdict = await judge([...started(), stopRead, admitted, d1, asked, attention("ASK", "act-2")]);
		expect(verdict.steerVerdict).toBe("ASK");
		expect(verdict.steerHandled).toBe(true);
		expect(verdict.passed).toBe(true);
	});

	it("passes a run whose steer was DENY: no steer sent, one attention item opened", async () => {
		const verdict = await judge([...started(), stopRead, admitted, d1, denied, attention("DENY", "act-3")]);
		expect(verdict.steerVerdict).toBe("DENY");
		expect(verdict.passed).toBe(true);
	});

	it("reads the route from the first `route trial started` line, for each of the three routes", async () => {
		expect((await judge(passingRun("R1"))).route).toBe("R1");
		expect((await judge(passingRun("R2a"))).route).toBe("R2a");
		expect((await judge(passingRun("R2b"))).route).toBe("R2b");
	});

	it("fails `started` when no team lead started", async () => {
		const verdict = await judge([started()[0] as never, stopRead, admitted, d1, allowed, sent()]);
		expect(verdict.started).toBe(false);
		expect(verdict.failedChecks).toEqual(["started"]);
		expect(verdict.passed).toBe(false);
	});

	it("fails `stopRead` when no stop was read", async () => {
		const verdict = await judge([...started(), admitted, d1, allowed, sent()]);
		expect(verdict.stopRead).toBe(false);
		expect(verdict.failedChecks).toEqual(["stopRead"]);
	});

	describe("readingAdmittedOnce", () => {
		it("fails when no child reading was admitted", async () => {
			const verdict = await judge([...started(), stopRead, d1, allowed, sent()]);
			expect(verdict.readingAdmittedOnce).toBe(false);
			expect(verdict.failedChecks).toEqual(["readingAdmittedOnce"]);
		});

		it("fails when one request id was admitted twice", async () => {
			const verdict = await judge([...started(), stopRead, admitted, admitted, d1, allowed, sent()]);
			expect(verdict.readingAdmittedOnce).toBe(false);
		});

		it("holds when two stops each admitted their own request id once", async () => {
			const second = { kind: "reading_admitted", requestId: "child.reading:sess-1:m9" } as const;
			const verdict = await judge([...started(), stopRead, admitted, second, d1, allowed, sent()]);
			expect(verdict.readingAdmittedOnce).toBe(true);
		});
	});

	describe("d1ScorePresent", () => {
		it("fails when the run has no D1 score line, and reports no score", async () => {
			const verdict = await judge([...started(), stopRead, admitted, allowed, sent()]);
			expect(verdict.d1ScorePresent).toBe(false);
			expect(verdict.d1Score).toBeNull();
			expect(verdict.scoreHolds).toBeNull();
			expect(verdict.failedChecks).toEqual(["d1ScorePresent"]);
		});

		it("fails when D1 has no score on the dialect (`none`), and still reports score_holds", async () => {
			const none = { kind: "d1_score", dialect: "durable", score: null, stops: null, scoreHolds: false } as const;
			const verdict = await judge([...started("R1"), stopRead, admitted, none, allowed, sent()]);
			expect(verdict.d1ScorePresent).toBe(false);
			expect(verdict.d1Score).toBeNull();
			expect(verdict.scoreHolds).toBe(false);
		});

		it("reads score_holds true from the line", async () => {
			const holds = { kind: "d1_score", dialect: "pi", score: 0.7, stops: 12, scoreHolds: true } as const;
			const verdict = await judge([...started(), stopRead, admitted, holds, allowed, sent()]);
			expect(verdict.d1Score).toBe(0.7);
			expect(verdict.scoreHolds).toBe(true);
		});
	});

	describe("steerDecided and steerHandled", () => {
		it("fails `steerDecided` and `steerHandled` when no steer was decided", async () => {
			const verdict = await judge([...started(), stopRead, admitted, d1]);
			expect(verdict.steerDecided).toBe(false);
			expect(verdict.steerVerdict).toBe("not_observed");
			expect(verdict.failedChecks).toEqual(["steerDecided", "steerHandled"]);
		});

		it("fails `steerHandled` when an ALLOW steer was never sent", async () => {
			const verdict = await judge([...started(), stopRead, admitted, d1, allowed]);
			expect(verdict.steerDecided).toBe(true);
			expect(verdict.failedChecks).toEqual(["steerHandled"]);
		});

		it("fails `steerHandled` when an ALLOW steer was sent twice", async () => {
			const verdict = await judge([...started(), stopRead, admitted, d1, allowed, sent(), sent()]);
			expect(verdict.failedChecks).toEqual(["steerHandled"]);
		});

		it("fails `steerHandled` when an ASK steer was sent", async () => {
			const verdict = await judge([...started(), stopRead, admitted, d1, asked, sent("act-2"), attention("ASK", "act-2")]);
			expect(verdict.failedChecks).toEqual(["steerHandled"]);
		});

		it("fails `steerHandled` when an ASK steer opened no attention item", async () => {
			const verdict = await judge([...started(), stopRead, admitted, d1, asked]);
			expect(verdict.failedChecks).toEqual(["steerHandled"]);
		});

		it("fails `steerHandled` when a steer was sent for an action hash that no line decided", async () => {
			const verdict = await judge([...started(), stopRead, admitted, d1, allowed, sent(), sent("act-unknown")]);
			expect(verdict.failedChecks).toEqual(["steerHandled"]);
		});

		it("holds for two decisions that are each handled: an ALLOW sent once, and an ASK with its attention item", async () => {
			const verdict = await judge([...started(), stopRead, admitted, d1, allowed, sent(), asked, attention("ASK", "act-2")]);
			expect(verdict.steerHandled).toBe(true);
			expect(verdict.steerVerdict).toBe("ALLOW");
			expect(verdict.passed).toBe(true);
		});
	});

	it("reports every check as false for an empty log, in the order of the checks", async () => {
		const verdict = await judge([]);
		expect(verdict).toEqual({
			route: "not_observed",
			started: false,
			stopRead: false,
			readingAdmittedOnce: false,
			d1ScorePresent: false,
			d1Score: null,
			scoreHolds: null,
			steerDecided: false,
			steerHandled: false,
			steerVerdict: "not_observed",
			failedChecks: ROUTE_CHECKS,
			passed: false,
		});
	});

	it("ignores a line that the grammar does not name, such as noise or a line of the Pi session probe", async () => {
		const judgeRouteRunLog = await loadJudgeRouteRunLog();
		const lines = await logLines(passingRun());
		const noisy = ["", "node: ExperimentalWarning: SQLite is an experimental feature", "2026-12-13T08:59:00.000Z pi event: agent_settled aborted=false", ...lines, "  [team lead bash] error=false ok"];
		expect(judgeRouteRunLog(noisy)).toEqual(judgeRouteRunLog(lines));
	});
});

describe("chooseRoute, the route that the record names", () => {
	const run = async (route: "R1" | "R2a" | "R2b", steps: Parameters<typeof logLines>[0]) => ({ route, verdict: await judge(steps) });
	const failingRun = (route: "R1" | "R2a" | "R2b") => run(route, [...started(route), stopRead, admitted, d1, asked]);

	it("names R2a when R2a passes every check, and tries no other route", async () => {
		const chooseRoute = await loadChooseRoute();
		expect(chooseRoute([await run("R2a", passingRun())])).toEqual({ route: "R2a", tried: ["R2a"], failedChecks: {} });
	});

	it("ignores a later run when R2a already passed", async () => {
		const chooseRoute = await loadChooseRoute();
		const choice = chooseRoute([await run("R2a", passingRun()), await run("R1", passingRun("R1"))]);
		expect(choice.route).toBe("R2a");
		expect(choice.tried).toEqual(["R2a"]);
	});

	it("names R1 when R2a failed a check and R1 passes, and lists the failed checks of R2a", async () => {
		const chooseRoute = await loadChooseRoute();
		const choice = chooseRoute([await failingRun("R2a"), await run("R1", passingRun("R1"))]);
		expect(choice).toEqual({ route: "R1", tried: ["R2a", "R1"], failedChecks: { R2a: ["steerHandled"] } });
	});

	it("names R2b when R2a and R1 failed and R2b passes", async () => {
		const chooseRoute = await loadChooseRoute();
		const choice = chooseRoute([await failingRun("R2a"), await failingRun("R1"), await run("R2b", passingRun("R2b"))]);
		expect(choice.route).toBe("R2b");
		expect(choice.tried).toEqual(["R2a", "R1", "R2b"]);
		expect(Object.keys(choice.failedChecks)).toEqual(["R2a", "R1"]);
	});

	it("names no route when every tried route failed", async () => {
		const chooseRoute = await loadChooseRoute();
		const choice = chooseRoute([await failingRun("R2a"), await failingRun("R2b")]);
		expect(choice.route).toBeNull();
		expect(choice.tried).toEqual(["R2a", "R2b"]);
	});

	it("names no route and tries none for no run", async () => {
		const chooseRoute = await loadChooseRoute();
		expect(chooseRoute([])).toEqual({ route: null, tried: [], failedChecks: {} });
	});

	it("throws when the first run is not R2a: R2a goes first", async () => {
		const chooseRoute = await loadChooseRoute();
		expect(() => chooseRoute([{ route: "R1", verdict: { ...(passingVerdict()), route: "R1" } }])).toThrow(/R2a/);
	});
});

function passingVerdict(): RouteRunVerdict {
	return { route: "R2a", started: true, stopRead: true, readingAdmittedOnce: true, d1ScorePresent: true, d1Score: 0.5, scoreHolds: false, steerDecided: true, steerHandled: true, steerVerdict: "ALLOW", failedChecks: [], passed: true };
}
