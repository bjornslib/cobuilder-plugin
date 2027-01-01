// The interface between the Durable host and a team lead route for board calls (contracts.md, "Data models").
import type { BridgeResult } from "./bridge_result.ts";

export type { BridgeResult, PendingNotice } from "./bridge_result.ts";

/** The board arguments of one call of a team lead, as Board 0.13 names them. The host checks them. */
export type BoardArgs = { action?: string; [key: string]: unknown };

/** The board of the team leads. A route answers each board dialog of a team lead with it. */
export type TeamLeadBoard = {
	callBoard(childId: string, dialogId: string, args: BoardArgs): Promise<BridgeResult>;
	/** Convenience shorthand for `callBoard(childId, randomUUID(), args)`. */
	call?(childId: string, args: BoardArgs): Promise<BridgeResult>;
	/** Call it after the response that holds these outcomes is written to the team lead. */
	markLeadReported(childId: string, requestIds: string[]): Promise<void>;
};
