/** One board call of a seat. The allowed actions come from `contracts.md`; the refused ones stay in the type, because the host must take them to refuse them. */
export type BoardArgs = {
	action?:
		| "get_channels"
		| "list_threads"
		| "read_thread"
		| "read_post"
		| "search_posts"
		| "post"
		| "reply"
		| "subscribe"
		| "unsubscribe"
		| "help"
		| "set_status"
		| "create_channel"
		| "attach"
		| "detach"
		| "list_boards";
	channel_name?: string;
	new_channel_name?: string;
	thread_id?: string;
	message_id?: string;
	text?: string;
	status?: "open" | "completed" | "abandoned";
	comment?: string;
	target_agent?: string;
	board_id?: string;
	agents_to_notify?: string[];
	[key: string]: unknown;
};

export type PendingNotice = { request_id: string; action: string; thread_id?: string; outcome: string };

export type BridgeResult =
	| { v: 1; ok: true; text: string; pending_outcomes?: PendingNotice[] }
	| { v: 1; ok: false; reason: string; pending_outcomes?: PendingNotice[] };

export type SeatCallState = "queued" | "in-flight" | "unknown" | "done";

export type PendingOutcome = PendingNotice & { lead_reported: boolean; orchestrator_notified: boolean };

/** A point where a test kills the host: three of one seat call, and two of the restart report. */
export type KillPoint = "queued" | "before-commit" | "after-commit" | "after-restart-write" | "after-orchestrator-send";
export type KillHook = (point: KillPoint, requestId: string) => void | Promise<void>;

export type BoardPostRow = { threadId: string; author: string; text: string };

/** The pinned contract of `board_family_host.ts`, per `docs/plans/priority-dev-board/03-program-design.md`. */
export type BoardFamilyHost = {
	callBoard(leadId: string, dialogId: string, args: BoardArgs): Promise<BridgeResult>;
	/** The orchestrator conversation itself makes the real `board` tool call. */
	callAsOrchestrator(dialogId: string, args: BoardArgs): Promise<BridgeResult>;
	markLeadReported(leadId: string, requestIds: string[]): Promise<void>;
	orchestratorInputs(): Promise<string[]>;
	boardPosts(): Promise<BoardPostRow[]>;
	seatCalls(): Promise<{ requestId: string; leadId: string; state: SeatCallState }[]>;
	pendingOutcomes(leadId: string): Promise<PendingOutcome[]>;
	close(): Promise<void>;
};

export type OpenBoardFamilyHost = (o: {
	storeFile: string;
	leadIds: string[];
	budgetMs?: number;
	at?: KillHook;
}) => Promise<BoardFamilyHost>;
