// The done check at a stop of a team lead: the host runs it, keeps its result, and reports it with the stop of its leaf (openrig-borrowings E8).
import type { Harness } from "@earendil-works/pi-durable";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { saveCheckResult } from "../team_lead_registry/team_lead_records.ts";
import type { CheckReport, CheckResult } from "./done_check.ts";

/** The check of one job: the command of the engineer's `Check:` line, and the newest result. */
export type JobCheck = { command: string; result?: CheckResult };

/** What the host shows of a check. With `leafId`, a result of another stop counts as not run. Undefined: the job has no check. */
export function checkReport(check: JobCheck | undefined, leafId?: string): CheckReport | undefined {
	if (check === undefined) return undefined;
	const { result } = check;
	if (result === undefined || (leafId !== undefined && result.leafId !== leafId)) return { state: "not run yet", changed: [] };
	return { state: result.state, changed: result.changed };
}

export type StopCheckDeps = {
	harness: Harness;
	memory: { checks: Map<string, JobCheck> };
	route: Pick<TeamLeadRoute, "runCheck">;
	redact(text: string): string;
};

/** Run the check of the job at the stop `leafId`, once for each stop. A check that cannot run reads not met. */
export async function checkStop(d: StopCheckDeps, childId: string, leafId: string): Promise<void> {
	const check = d.memory.checks.get(childId);
	// A result of this leaf that still reads running comes from a host that ended during the run.
	if (check === undefined || (check.result?.leafId === leafId && check.result.state !== "running")) return;
	const keep = async (result: CheckResult) => {
		check.result = result;
		await saveCheckResult(d.harness, childId, result);
	};
	await keep({ leafId, state: "running", changed: [] });
	try {
		if (d.route.runCheck === undefined) throw new Error("This route runs no check");
		await keep({ leafId, ...(await d.route.runCheck(childId, check.command)) });
	} catch (error) {
		console.error(`The check of team lead ${childId} could not run: ${d.redact(String(error))}`);
		await keep({ leafId, state: "not met", changed: [] });
	}
}
