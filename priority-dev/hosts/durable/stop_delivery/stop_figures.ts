import type { LeadStats, TeamLeadRoute } from "./team_lead_route.ts";

type OnStop = Parameters<TeamLeadRoute["onStop"]>[0];

/** At each stop, ask the route for the figures of the lead, then run `handler`. No stop waits for them, and a failed request leaves none. */
export function figuresAtStop(route: TeamLeadRoute, figures: Map<string, LeadStats>, handler: OnStop, onCost?: (childId: string, cost: number) => Promise<void>): OnStop {
	const ask = async (childId: string) => {
		figures.delete(childId);
		const stats = await route.stats?.(childId);
		if (stats) {
			figures.set(childId, stats);
			if (stats.cost !== null) await onCost?.(childId, stats.cost);
		}
	};
	return (stop) => {
		ask(stop.childId).catch((error: unknown) => console.warn(`Team lead ${stop.childId} gave no figures: ${String(error)}`));
		return handler(stop);
	};
}
