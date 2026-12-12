import { expect } from "vitest";

/** Which way a team lead reaches the host. The same three names as `Route` of `hosts/durable/stop_delivery/team_lead_route.ts`. */
export type Route = "R1" | "R2a" | "R2b";

/**
 * One event of a route trial. The probe logs each one as `<iso> <describeRouteStep(step)>`, and `judgeRouteRunLog` reads the lines back,
 * so the run log grammar has this one writer. `score` and `stops` are null when D1 has no score on the dialect of the stop (the log then says `none`).
 */
export type RouteStep =
	| { kind: "trial_started"; route: Route; machine: string; model: string }
	| { kind: "team_lead_started"; childId: string; sessionFile: string }
	| { kind: "stop_read"; childId: string; leafId: string; readingHash: string }
	| { kind: "reading_admitted"; requestId: string }
	| { kind: "d1_score"; dialect: string; score: number | null; stops: number | null; scoreHolds: boolean }
	| { kind: "steer_decided"; verdict: "ALLOW" | "ASK" | "DENY"; ruleId: string; actionHash: string }
	| { kind: "steer_sent"; childId: string; actionHash: string }
	| { kind: "attention_opened"; level: "N0" | "N1" | "N2"; verdict: "ASK" | "DENY"; actionHash: string };

export type RouteCheck = "started" | "stopRead" | "readingAdmittedOnce" | "d1ScorePresent" | "steerDecided" | "steerHandled";

/** The checks, in the order of `failedChecks`. */
export const ROUTE_CHECKS: RouteCheck[] = ["started", "stopRead", "readingAdmittedOnce", "d1ScorePresent", "steerDecided", "steerHandled"];

/**
 * What a route trial shows, as `judgeRouteRunLog` reads it from the run log.
 *   started              a `route trial started` line and a `team lead started` line
 *   stopRead             a `stop read` line
 *   readingAdmittedOnce  at least one `child reading admitted` line, and no request id twice
 *   d1ScorePresent       a `d1 score` line with a number (not `none`)
 *   steerDecided         at least one `steer decided` line
 *   steerHandled         for each action hash that was decided: ALLOW has exactly one `steer sent` line, and ASK or DENY has no `steer sent`
 *                        line and at least one `attention opened` line. A `steer sent` line for an action hash that was never decided fails it.
 * `d1Score` and `scoreHolds` come from the first `d1 score` line. `steerVerdict` is the verdict of the first `steer decided` line.
 * `failedChecks` lists the checks that are false, in the order of ROUTE_CHECKS. `passed` is true when it is empty.
 */
export type RouteRunVerdict = {
	route: Route | "not_observed";
	started: boolean;
	stopRead: boolean;
	readingAdmittedOnce: boolean;
	d1ScorePresent: boolean;
	d1Score: number | null;
	scoreHolds: boolean | null;
	steerDecided: boolean;
	steerHandled: boolean;
	steerVerdict: "ALLOW" | "ASK" | "DENY" | "not_observed";
	failedChecks: RouteCheck[];
	passed: boolean;
};

/** The route that the record names, and what the trials showed. `runs` come in the order that the probe tried them: R2a first. */
export type RouteChoice = { route: Route | null; tried: Route[]; failedChecks: Partial<Record<Route, RouteCheck[]>> };

export type DescribeRouteStep = (step: RouteStep) => string;
export type JudgeRouteRunLog = (lines: string[]) => RouteRunVerdict;
export type ChooseRoute = (runs: { route: Route; verdict: RouteRunVerdict }[]) => RouteChoice;

export async function exportOf<T>(specifier: string, name: string): Promise<T> {
	// A variable specifier keeps a missing module a failing assertion, not an import error.
	const loaded: Record<string, unknown> = await import(/* @vite-ignore */ specifier).catch((error: unknown) => {
		if (/Cannot find module|Failed to load url|Failed to resolve/i.test(String(error))) return {};
		throw error;
	});
	expect(typeof loaded[name], `${specifier} must export ${name}`).toBe("function");
	return loaded[name] as T;
}

const MODULE = "../route_trial_run.ts";
export const loadDescribeRouteStep = () => exportOf<DescribeRouteStep>(MODULE, "describeRouteStep");
export const loadJudgeRouteRunLog = () => exportOf<JudgeRouteRunLog>(MODULE, "judgeRouteRunLog");
export const loadChooseRoute = () => exportOf<ChooseRoute>(MODULE, "chooseRoute");

const at = (second: number) => `2026-12-13T09:00:${String(second).padStart(2, "0")}.000Z`;

/** The log line of one step, with a time that counts up from the number of the line. */
export async function logLines(steps: RouteStep[]): Promise<string[]> {
	const describeRouteStep = await loadDescribeRouteStep();
	return steps.map((step, index) => `${at(index)} ${describeRouteStep(step)}`);
}

export const CHILD = "team-lead-7";
export const SESSION_FILE = "/tmp/priority-dev-route-choice/team-lead-7.jsonl";
export const REQUEST_ID = "child.reading:sess-1:m4";

export const started = (route: Route = "R2a"): RouteStep[] => [
	{ kind: "trial_started", route, machine: "lightning", model: "ollama/glm-5.4" },
	{ kind: "team_lead_started", childId: CHILD, sessionFile: SESSION_FILE },
];
export const stopRead: RouteStep = { kind: "stop_read", childId: CHILD, leafId: "m4", readingHash: "hash-1" };
export const admitted: RouteStep = { kind: "reading_admitted", requestId: REQUEST_ID };
export const d1: RouteStep = { kind: "d1_score", dialect: "pi", score: 0.497, stops: 37, scoreHolds: false };
export const allowed: RouteStep = { kind: "steer_decided", verdict: "ALLOW", ruleId: "steer-d1-continue", actionHash: "act-1" };
export const asked: RouteStep = { kind: "steer_decided", verdict: "ASK", ruleId: "no-match", actionHash: "act-2" };
export const denied: RouteStep = { kind: "steer_decided", verdict: "DENY", ruleId: "needs-human-or-abstain", actionHash: "act-3" };
export const sent = (actionHash = "act-1"): RouteStep => ({ kind: "steer_sent", childId: CHILD, actionHash });
export const attention = (verdict: "ASK" | "DENY" = "ASK", actionHash = "act-2"): RouteStep => ({ kind: "attention_opened", level: "N1", verdict, actionHash });

/** The steps of a whole run that passes every check, with an ALLOW that is sent once. Each test changes one part. */
export const passingRun = (route: Route = "R2a"): RouteStep[] => [...started(route), stopRead, admitted, d1, allowed, sent()];
