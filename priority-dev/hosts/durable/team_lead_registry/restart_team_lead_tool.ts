import { defineTool } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import { escapeData } from "../stop_delivery/team_lead_data_quote.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";

export type RestartTeamLeadDeps = { route: Pick<TeamLeadRoute, "restart" | "running">; known(childId: string): boolean };

/** The tool `restart_team_lead` { childId }: start a team lead again when its process does not run. A running lead is left as it is. */
export function restartTeamLeadTool(d: RestartTeamLeadDeps) {
	const restarts = new Map<string, Promise<string>>();
	const restart = async (childId: string) => {
		if (d.route.running?.(childId) === true) return `Team lead ${childId} already runs. Nothing was started.`;
		await d.route.restart(childId);
		return `Team lead ${childId} started again on its session. It got no task.`;
	};
	// Calls for one team lead that overlap share one restart, so no call replaces the process that another one starts.
	const restartOnce = (childId: string) => {
		const pending = restarts.get(childId);
		if (pending !== undefined) return pending;
		const started = restart(childId).finally(() => restarts.delete(childId));
		restarts.set(childId, started);
		return started;
	};
	return defineTool({
		name: "restart_team_lead",
		description: "Start a stopped team lead again on its session. It gets no task. A team lead that runs is left as it is.",
		parameters: obj({ childId: str() }),
		// A call that a host restart cut off is not run again: the stored team leads may not be adopted yet.
		replay: "unsafe",
		execute: async (args) => {
			if (!d.known(args.childId)) throw new Error(`Unknown team lead ${escapeData(args.childId)}`);
			return { output: [{ type: "text" as const, text: await restartOnce(args.childId) }] };
		},
	});
}
