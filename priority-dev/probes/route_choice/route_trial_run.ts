// The pure part of the route probe. `describeRouteStep` writes one run log line for one step, `judgeRouteRunLog` reads the lines back,
// and `chooseRoute` names the route from the verdicts of the runs. The live run is `route_trial_probe.ts`. This module has no side effect on import.

/** Which way a team lead reaches the host. The same three names as `Route` of `hosts/durable/stop_delivery/team_lead_route.ts`. */
export type Route = "R1" | "R2a" | "R2b";

/** One event of a route trial. `score` and `stops` are null when D1 has no score on the dialect of the stop. */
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
 * What a route trial shows, as `judgeRouteRunLog` reads it from the run log. `d1Score` and `scoreHolds` come from the first `d1 score` line,
 * and `steerVerdict` from the first `steer decided` line. `failedChecks` lists the false checks in the order of ROUTE_CHECKS.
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

/** The route that the record names, and what the trials showed. */
export type RouteChoice = { route: Route | null; tried: Route[]; failedChecks: Partial<Record<Route, RouteCheck[]>> };

const orNone = (value: number | null) => (value === null ? "none" : String(value));

/** The run log text of one step, without the time. `judgeRouteRunLog` reads these lines, so the grammar has this one writer. */
export function describeRouteStep(step: RouteStep): string {
	switch (step.kind) {
		case "trial_started":
			return `route trial started: route=${step.route} machine=${step.machine} model=${step.model}`;
		case "team_lead_started":
			return `team lead started: childId=${step.childId} session=${step.sessionFile}`;
		case "stop_read":
			return `stop read: childId=${step.childId} leaf=${step.leafId} readingHash=${step.readingHash}`;
		case "reading_admitted":
			return `child reading admitted: requestId=${step.requestId}`;
		case "d1_score":
			return `d1 score: dialect=${step.dialect} score=${orNone(step.score)} stops=${orNone(step.stops)} score_holds=${step.scoreHolds}`;
		case "steer_decided":
			return `steer decided: verdict=${step.verdict} rule=${step.ruleId} actionHash=${step.actionHash}`;
		case "steer_sent":
			return `steer sent: childId=${step.childId} actionHash=${step.actionHash}`;
		case "attention_opened":
			return `attention opened: level=${step.level} verdict=${step.verdict} actionHash=${step.actionHash}`;
	}
}

const LINE = {
	trial: /^\S+ route trial started: route=(R1|R2a|R2b) machine=\S+ model=\S+$/,
	lead: /^\S+ team lead started: childId=\S+ session=\S+$/,
	stop: /^\S+ stop read: childId=\S+ leaf=\S+ readingHash=\S+$/,
	admitted: /^\S+ child reading admitted: requestId=(\S+)$/,
	d1: /^\S+ d1 score: dialect=\S+ score=(\d+(?:\.\d+)?|none) stops=(?:\d+|none) score_holds=(true|false)$/,
	decided: /^\S+ steer decided: verdict=(ALLOW|ASK|DENY) rule=\S+ actionHash=(\S+)$/,
	sent: /^\S+ steer sent: childId=\S+ actionHash=(\S+)$/,
	attention: /^\S+ attention opened: level=N[012] verdict=(?:ASK|DENY) actionHash=(\S+)$/,
} as const;

type Verdict = "ALLOW" | "ASK" | "DENY";

/** Read the lines of one route trial. A line that the grammar does not name is ignored. */
export function judgeRouteRunLog(lines: string[]): RouteRunVerdict {
	let route: Route | "not_observed" = "not_observed";
	let teamLeadStarted = false;
	let stopRead = false;
	const admittedIds: string[] = [];
	let d1: { score: number | null; holds: boolean } | undefined;
	const decided = new Map<string, Verdict>();
	let firstVerdict: Verdict | undefined;
	const sent: string[] = [];
	const attention = new Set<string>();
	for (const line of lines) {
		const trial = LINE.trial.exec(line);
		if (trial !== null && route === "not_observed") route = trial[1] as Route;
		if (LINE.lead.test(line)) teamLeadStarted = true;
		if (LINE.stop.test(line)) stopRead = true;
		const admitted = LINE.admitted.exec(line);
		if (admitted !== null) admittedIds.push(admitted[1] as string);
		const score = LINE.d1.exec(line);
		if (score !== null && d1 === undefined) d1 = { score: score[1] === "none" ? null : Number(score[1]), holds: score[2] === "true" };
		const decision = LINE.decided.exec(line);
		if (decision !== null) {
			firstVerdict ??= decision[1] as Verdict;
			if (!decided.has(decision[2] as string)) decided.set(decision[2] as string, decision[1] as Verdict);
		}
		const steerSent = LINE.sent.exec(line);
		if (steerSent !== null) sent.push(steerSent[1] as string);
		const opened = LINE.attention.exec(line);
		if (opened !== null) attention.add(opened[1] as string);
	}
	const handled =
		decided.size > 0 &&
		sent.every((hash) => decided.has(hash)) &&
		[...decided].every(([hash, verdict]) => {
			const sentCount = sent.filter((sentHash) => sentHash === hash).length;
			return verdict === "ALLOW" ? sentCount === 1 : sentCount === 0 && attention.has(hash);
		});
	const checks: Record<RouteCheck, boolean> = {
		started: route !== "not_observed" && teamLeadStarted,
		stopRead,
		readingAdmittedOnce: admittedIds.length > 0 && new Set(admittedIds).size === admittedIds.length,
		d1ScorePresent: d1?.score !== null && d1?.score !== undefined,
		steerDecided: decided.size > 0,
		steerHandled: handled,
	};
	const failedChecks = ROUTE_CHECKS.filter((check) => !checks[check]);
	return {
		route,
		...checks,
		d1Score: d1?.score ?? null,
		scoreHolds: d1?.holds ?? null,
		steerVerdict: firstVerdict ?? "not_observed",
		failedChecks,
		passed: failedChecks.length === 0,
	};
}

/**
 * The route that the record names. The runs come in the order that the probe tried them, and R2a goes first. The first run that passes every check
 * names its route, and a later run is ignored. `failedChecks` lists the failed checks of each route that was tried and did not pass.
 */
export function chooseRoute(runs: { route: Route; verdict: RouteRunVerdict }[]): RouteChoice {
	if (runs[0] !== undefined && runs[0].route !== "R2a") throw new Error(`The first route trial is R2a, not ${runs[0].route}`);
	const tried: Route[] = [];
	const failedChecks: Partial<Record<Route, RouteCheck[]>> = {};
	for (const { route, verdict } of runs) {
		tried.push(route);
		if (verdict.passed) return { route, tried, failedChecks };
		failedChecks[route] = verdict.failedChecks;
	}
	return { route: null, tried, failedChecks };
}
