import { defineTask } from "@earendil-works/pi-durable";
import type { createBoard } from "@howaboua/pi-durable-board";
import type { AttentionItem } from "../attention_notification/attention_item.ts";
import { closeItemIn } from "../attention_notification/closed_item.ts";
import { addBoardSend } from "../board_wake/board_sends.ts";
import { postSummary } from "./board_post_tool.ts";
import { HeldPosts } from "./held_post.ts";
import { type BoardPostArgs, runBoardPost } from "./run_board_post.ts";

type BoardTool = ReturnType<typeof createBoard>["tool"];
type ToolApi = Parameters<BoardTool["execute"]>[1];

/** The held post of one attention item that the engineer allowed, that item, and the time of the press. A task of an older store has neither. */
export type PressInput = { actionHash: string; args: BoardPostArgs; item?: AttentionItem; pressedAt?: number };

/**
 * The task that posts one allowed held post. A press has no tool call, so this task is the one that Board keys its mutation receipt by.
 * Board's commit of the post also marks the held post as posted, retires the attention item, and completes the task.
 * A post that Board refuses faults the task, with Board's reason as the error.
 */
export function heldPostPressTask(tool: BoardTool) {
	return defineTask<PressInput, { phase: "post" }, null>({
		name: "priority.held_post_press",
		version: 1,
		initial: () => ({ phase: "post" }),
		abort: (_task, rt, context) => rt.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
		phases: {
			post: async (task, rt, context) => {
				const { actionHash, args, item, pressedAt } = task.input;
				const commit = async (change: Parameters<ToolApi["commit"]>[0]) => {
					let value: unknown;
					await rt.commit(async (tx) => {
						value = await change(tx);
						(await tx.doc(HeldPosts, actionHash, { actionHash, args, state: "held" })).state = "posted";
						const at = pressedAt ?? Date.now();
						await closeItemIn(tx, actionHash, item, { reason: "allowed", by: "engineer", closedAt: at, answer: "The post is on the board." });
						await addBoardSend(tx, { at, kind: "board-post", by: "engineer", text: postSummary(args) });
						return { status: "terminal", outcome: { status: "completed", result: null } };
					}, context);
					return value;
				};
				const api = { taskId: task.id, conversationId: task.conversationId, env: undefined, agent: async () => ({}), commit } as unknown as ToolApi;
				await runBoardPost(tool, args, api, context);
			},
		},
	});
}

export type HeldPostPressTask = ReturnType<typeof heldPostPressTask>;
