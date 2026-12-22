import type { TeamLeadRoute } from "../../stop_delivery/team_lead_route.ts";

/** The only text that a `board-steer` sends. It never holds post text. */
const LINE = /^Read board thread [A-Za-z0-9_-]{1,64}$/;

/** The payload of a `board-steer` action. */
export type BoardSteer = { childId: string; threadId: string; lastMessageId: string; text: string };

export const boardSteerOf = (childId: string, threadId: string, lastMessageId: string): BoardSteer => ({ childId, threadId, lastMessageId, text: `Read board thread ${threadId}` });

export const isFixedLine = (steer: BoardSteer) => LINE.test(steer.text);

/**
 * Send one `board-steer` to its team lead. It asks no gate and counts no cap: the caller holds the ALLOW, of the policy
 * or of a press of the engineer. It throws for any text but the fixed line.
 */
export async function sendLeadSteer(steer: BoardSteer, route: Pick<TeamLeadRoute, "steer">): Promise<"queued" | "refused"> {
	if (!isFixedLine(steer)) throw new Error(`Not the fixed steer of a board thread: ${JSON.stringify(steer.text)}`);
	return route.steer(steer.childId, steer.text);
}
