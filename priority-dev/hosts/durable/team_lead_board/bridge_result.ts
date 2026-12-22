/** One interrupted call, as a team lead sees it. */
export type PendingNotice = { request_id: string; action: string; thread_id?: string; outcome: string };

/** The answer to one board call of a team lead. */
export type BridgeResult =
	| { v: 1; ok: true; text: string; pending_outcomes?: PendingNotice[] }
	| { v: 1; ok: false; reason: string; pending_outcomes?: PendingNotice[] };
