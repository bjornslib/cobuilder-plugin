import { type ConversationId, defineTool, type Extension } from "@earendil-works/pi-durable";
import type { createBoard } from "@howaboua/pi-durable-board";

/** The write actions of Board's `board` tool that the orchestrator does not have. Its posts go through the steer gate. */
const REFUSED = new Set(["post", "reply", "set_status", "create_channel", "attach", "detach"]);
/** The board address of the orchestrator: it is the anchor of its board family. */
const OWN_ADDRESS = "/root";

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
export function readOnlyBoard(board: ReturnType<typeof createBoard>, isOrchestrator: (id: ConversationId) => boolean): Extension {
	const tool = defineTool({
		...board.tool,
		execute: async (args, api, context) => {
			const why = isOrchestrator(api.conversationId) ? refusal(args as { action?: string; target_agent?: string }) : undefined;
			if (why !== undefined) throw new Error(why);
			return board.tool.execute(args, api, context);
		},
	});
	return { ...board.extension, tools: [tool] };
}
