import { defineTool } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import { escapeData } from "../stop_delivery/team_lead_data_quote.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { REFUSED_DETAILS } from "../team_lead_oversight/refused_call_guard.ts";

export type RestartOutcome = "running" | "started";

/**
 * Starts a team lead again when its process does not run. Calls for one team lead that overlap share one restart, so no call replaces the process
 * that another one starts. One host has one restarter, for the tool `restart_team_lead` and for the press of the engineer.
 */
export function teamLeadRestarter(route: Pick<TeamLeadRoute, "restart" | "running">): (childId: string) => Promise<RestartOutcome> {
	const restarts = new Map<string, Promise<RestartOutcome>>();
	const restart = async (childId: string): Promise<RestartOutcome> => {
		if (route.running?.(childId) === true) return "running";
		await route.restart(childId);
		return "started";
	};
	return (childId) => {
		const pending = restarts.get(childId);
		if (pending !== undefined) return pending;
		const started = restart(childId).finally(() => restarts.delete(childId));
		restarts.set(childId, started);
		return started;
	};
}

export type RestartTeamLeadDeps = { restart(childId: string): Promise<RestartOutcome>; known(childId: string, orchestratorId?: string): boolean; allow?(childId: string): Promise<boolean> };

const RESULT: Record<RestartOutcome, (childId: string) => string> = {
	running: (childId) => `Team lead ${childId} already runs. Nothing was started.`,
	started: (childId) => `Team lead ${childId} started again on its session. It got no task.`,
};

/** The tool `restart_team_lead` { childId }: start a team lead again when its process does not run. A running lead is left as it is. */
export function restartTeamLeadTool(d: RestartTeamLeadDeps) {
	return defineTool({
		name: "restart_team_lead",
		description: "Start a stopped team lead again on its session. It gets no task. A team lead that runs is left as it is.",
		parameters: obj({ childId: str() }),
		// A call that a host restart cut off is not run again: it starts a process.
		replay: "unsafe",
		execute: async (args, api) => {
			const callerId = api?.conversationId === undefined ? undefined : String(api.conversationId);
			if (!d.known(args.childId, callerId)) throw new Error(`Unknown team lead ${escapeData(args.childId)}`);
			if (d.allow !== undefined && !(await d.allow(args.childId))) {
				return { output: [{ type: "text" as const, text: `Team lead ${args.childId} was not restarted because the goal reached its cost target.` }], details: REFUSED_DETAILS, control: { terminate: true } };
			}
			const outcome = await d.restart(args.childId);
			return { output: [{ type: "text" as const, text: RESULT[outcome](args.childId) }], ...(outcome === "running" ? { details: REFUSED_DETAILS } : {}) };
		},
	});
}
