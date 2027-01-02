import { type ConversationId, defineTool, type Extension } from "@earendil-works/pi-durable";
import { bool, int, obj, opt, str } from "@earendil-works/pi-schema";
import type { createBoard } from "@howaboua/pi-durable-board";
import { givenArgs } from "../team_lead_board/team_lead_board.ts";

/** The write actions of Board's `board` tool that the orchestrator does not have. Its posts go through the steer gate. */
const REFUSED = new Set(["post", "reply", "set_status", "create_channel", "attach", "detach"]);
/** The board address of the orchestrator: it is the anchor of its board family. */
const OWN_ADDRESS = "/root";

/**
 * The fields of the allowed actions, as `board help` names them. Board 0.13 declares only `action`, so a model cannot pass the others.
 * Board checks which field goes with which action, so each one is optional here.
 */
const READ_FIELDS = obj({
	channel_name: opt(str()),
	thread_id: opt(str()),
	message_id: opt(str()),
	query: opt(str()),
	author: opt(str()),
	after_message_id: opt(str()),
	board_id: opt(str()),
	target_agent: opt(str()),
	full: opt(bool()),
	sort: opt(str()),
	recent_first: opt(bool()),
	limit: opt(int()),
	cursor: opt(str()),
	max_chars_per_post: opt(int()),
	offset_chars: opt(int()),
	limit_chars: opt(int()),
}).properties;

function refusal(args: { action?: string; target_agent?: string }): string | undefined {
	if (args.action !== undefined && REFUSED.has(args.action)) return `The board tool cannot ${args.action}: it only reads. Post through board_post.`;
	if ((args.action === "subscribe" || args.action === "unsubscribe") && args.target_agent !== undefined && args.target_agent !== OWN_ADDRESS) {
		return `The board tool can ${args.action} only you: leave out target_agent.`;
	}
	return undefined;
}

/**
 * Board's extension with a `board` tool that refuses the writes of the orchestrator. It keeps Board's name, sections, tasks, and hooks,
 * so notices and catch-up work as before. Each other conversation, as a seat of a team lead, has the whole tool. `board.tool` stays the unrefused tool.
 */
const EMPTY_THREADS = { results: [], n_returned: 0, has_more: false, next_cursor: null };

export function readOnlyBoard(board: ReturnType<typeof createBoard>, isOrchestrator: (id: ConversationId) => boolean): Extension {
	const tool = defineTool({
		...board.tool,
		parameters: { ...board.tool.parameters, properties: { ...board.tool.parameters.properties, ...READ_FIELDS } },
		execute: async (args, api, context) => {
			const orch = isOrchestrator(api.conversationId);
			const parsed = givenArgs(args as { action?: string; target_agent?: string });
			const why = orch ? refusal(parsed) : undefined;
			if (why !== undefined) throw new Error(why);
			try {
				return await board.tool.execute(args, api, context);
			} catch (error) {
				if (orch && parsed.action === "list_threads" && error instanceof Error && error.message === "Channel not found in this board") {
					return { output: [{ type: "text" as const, text: JSON.stringify(EMPTY_THREADS) }], details: EMPTY_THREADS };
				}
				throw error;
			}
		},
	});
	return { ...board.extension, tools: [tool] };
}
