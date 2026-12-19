// The team-lead route of a replay: the team leads are the ones that the recording holds, in the order of its stops. Nothing starts and no machine
// is reached. A start gives the next recorded childId, a steer is kept, and a stop handler is never called, because the replay admits each stop itself.

import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";

export type ReplayRoute = { route: TeamLeadRoute; started: string[]; steers: { childId: string; text: string }[] };

/** The route for the team leads `childIds`. `started` keeps the task of each start, the start that throws too. */
export function replayRoute(childIds: string[]): ReplayRoute {
	const started: string[] = [];
	const steers: { childId: string; text: string }[] = [];
	const route: TeamLeadRoute = {
		async start(task) {
			started.push(task);
			const childId = childIds[started.length - 1];
			if (childId === undefined) throw new Error(`the orchestrator started a team lead that the recording does not hold (it holds ${childIds.length})`);
			return { childId, sessionFile: "replay" };
		},
		onStop() {},
		async steer(childId, text) {
			steers.push({ childId, text });
			return "queued";
		},
		async restart() {},
	};
	return { route, started, steers };
}
