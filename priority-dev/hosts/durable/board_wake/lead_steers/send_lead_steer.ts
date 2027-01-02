import type { TeamLeadRoute } from "../../stop_delivery/team_lead_route.ts";

/** The only text that a `board-steer` sends. It never holds post text. */
const ID = "[A-Za-z0-9_-]{1,64}";
const LINE = new RegExp(`^Read board (thread ${ID}|threads ${ID}(, ${ID})+)$`);

/** The payload of a `board-steer` action. */
export type BoardSteer = { childId: string; threadId: string; lastMessageId: string; text: string; orchestratorId?: string };

export const boardSteerOf = (childId: string, threadId: string, lastMessageId: string, orchestratorId?: string): BoardSteer => ({
	childId,
	threadId,
	lastMessageId,
	text: `Read board thread ${threadId}`,
	...(orchestratorId === undefined ? {} : { orchestratorId }),
});

/** One steer for the steers of one lead: its line names each of their threads once. */
export function joinedSteer(steers: [BoardSteer, ...BoardSteer[]]): BoardSteer {
	const last = steers.at(-1)!;
	const threadIds = [...new Set(steers.map((steer) => steer.threadId))];
	return threadIds.length === 1 ? last : { ...last, text: `Read board threads ${threadIds.join(", ")}` };
}

export const isFixedLine = (steer: BoardSteer) => LINE.test(steer.text);

/**
 * Send one `board-steer` to its team lead. It asks no gate: the caller holds the ALLOW, of the policy
 * or of a press of the engineer. It throws for any text but the fixed line.
 */
export async function sendLeadSteer(steer: BoardSteer, route: Pick<TeamLeadRoute, "steer">): Promise<"queued" | "refused"> {
	if (!isFixedLine(steer)) throw new Error(`Not the fixed steer of a board thread: ${JSON.stringify(steer.text)}`);
	return route.steer(steer.childId, steer.text);
}
