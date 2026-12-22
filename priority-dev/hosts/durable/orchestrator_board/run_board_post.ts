import type { createBoard } from "@howaboua/pi-durable-board";

type BoardTool = ReturnType<typeof createBoard>["tool"];

/**
 * The posting executor: run one `board_post` once on Board, with the unrefused `board` tool. The conversation of `api` is the author,
 * and Board keys its mutation receipt by `api.taskId`, so a rerun of the same task posts nothing again.
 */
export function runBoardPost(tool: BoardTool, args: BoardPostArgs, api: Parameters<BoardTool["execute"]>[1], context: Parameters<BoardTool["execute"]>[2]) {
	return tool.execute(args, api, context);
}

/** The arguments of one `board_post` call: those of Board's `board` tool for the three write actions. */
export type BoardPostArgs = {
	action: "post" | "reply" | "set_status";
	thread_id?: string;
	channel_name?: string;
	new_channel_name?: string;
	status?: string;
	comment?: string;
	agents_to_notify?: string[];
	text?: string;
};
