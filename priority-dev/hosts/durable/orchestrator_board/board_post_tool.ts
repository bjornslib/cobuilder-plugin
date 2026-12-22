import { defineDoc, defineTool, type Harness, type ToolExecutionApi } from "@earendil-works/pi-durable";
import { arr, obj, opt, str } from "@earendil-works/pi-schema";
import type { createBoard } from "@howaboua/pi-durable-board";
import { attentionOnBlocked, type Notifier } from "../attention_notification/attention_notifier.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { GateDecision, OrchestratorState } from "../steer_gate/steer_gate.ts";
import { holdPost } from "./held_post.ts";
import { type BoardPostArgs, runBoardPost } from "./run_board_post.ts";

/** The longest post text or status comment, in characters: the same as for a post of a team lead. */
const MAX_POST_CHARS = 8000;
const ACTIONS = new Set(["post", "reply", "set_status"]);

export type BoardPostDeps = {
	board: ReturnType<typeof createBoard>;
	gate(args: BoardPostArgs): GateDecision;
	harness(): Harness;
	state(): OrchestratorState;
	notifier: Notifier;
	now(): number;
	redact(text: string): string;
};

/** The full post, as the engineer reads it on an attention item. */
function postSummary(args: BoardPostArgs): string {
	const rows: [string, string | undefined][] = [
		["Channel", args.channel_name],
		["New channel", args.new_channel_name],
		["Thread", args.thread_id],
		["Status", args.status],
		["Notify", args.agents_to_notify?.join(", ")],
		["Comment", args.comment],
		["Text", args.text],
	];
	return [`Board ${args.action}`, ...rows.flatMap(([name, value]) => (value === undefined ? [] : [`${name}: ${value}`]))].join("\n");
}

function checkedArgs(args: { action: string; text?: string; comment?: string }, redact: (text: string) => string): BoardPostArgs {
	if (!ACTIONS.has(args.action)) throw new Error("board_post takes the action post, reply, or set_status.");
	if (Math.max(args.text?.length ?? 0, args.comment?.length ?? 0) > MAX_POST_CHARS) throw new Error(`A board post holds at most ${MAX_POST_CHARS} characters.`);
	return redactStrings(redact, args) as BoardPostArgs;
}

/** Store the held post first, then open its attention item, so an open item always has its post. */
async function hold(d: BoardPostDeps, decision: GateDecision, args: BoardPostArgs): Promise<void> {
	const harness = d.harness();
	await holdPost(harness, decision.actionHash, args);
	const onBlocked = attentionOnBlocked({ harness, state: d.state, notifier: d.notifier, steer: { text: postSummary(args), now: d.now } });
	await onBlocked(decision);
}

/** Set in the commit of the post of one `board_post` task, so a rerun of that task knows that it posted. */
const Committed = defineDoc<{ posted: boolean }>({
	kind: "priority.board_post_committed",
	version: 1,
	scope: "task",
	initial: () => ({ posted: false }),
	checkpointWhen: () => false,
});

/** `api` with a commit that also marks this task as posted. */
function marking(api: ToolExecutionApi): ToolExecutionApi {
	const commit: ToolExecutionApi["commit"] = (change, ...rest) =>
		api.commit(async (tx) => {
			const value = await change(tx);
			(await tx.doc(Committed, api.taskId)).posted = true;
			return value;
		}, ...rest);
	return Object.assign(Object.create(api), { commit });
}

const said = (value: string) => ({ output: [{ type: "text" as const, text: value }] });

/**
 * The tool `board_post` of the orchestrator. The steer gate decides first: ALLOW posts, ASK holds the post and asks the engineer,
 * and DENY saves nothing. A DECIDE rule counts as ASK, and no decider is asked.
 */
export function boardPostTool(d: BoardPostDeps) {
	return defineTool({
		name: "board_post",
		description: "Post on the Agent board: a new post, a reply in a thread, or the status of a thread. The steer gate decides first.",
		parameters: obj({
			action: str(),
			thread_id: opt(str()),
			channel_name: opt(str()),
			new_channel_name: opt(str()),
			status: opt(str()),
			comment: opt(str()),
			agents_to_notify: opt(arr(str())),
			text: opt(str()),
		}),
		replay: "safe",
		executionMode: "sequential",
		execute: async (raw, api, context) => {
			const args = checkedArgs(raw, d.redact);
			const post = () => runBoardPost(d.board.tool, args, marking(api), context);
			// A rerun after the commit of the post: Board answers from its receipt, and the gate must not decide again.
			if ((await d.harness().snapshot(Committed, api.taskId, context))?.posted) return post();
			const decision = d.gate(args);
			if (decision.verdict === "ALLOW") return post();
			if (decision.verdict === "DENY") return said(`Board post outcome: denied by the rule ${decision.ruleId}. Nothing was posted.`);
			await hold(d, decision, args);
			return said(`Board post outcome: held by the rule ${decision.ruleId}. Nothing was posted, and an attention item is open for the engineer. Do not try again.`);
		},
	});
}
