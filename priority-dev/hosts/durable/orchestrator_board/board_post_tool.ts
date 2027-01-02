import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, defineTool, type Harness, ROOT_CONVERSATION_ID, type ToolExecutionApi } from "@earendil-works/pi-durable";
import { arr, obj, opt, str } from "@earendil-works/pi-schema";
import type { createBoard } from "@howaboua/pi-durable-board";
import { type AttentionItem, findAttention } from "../attention_notification/attention_item.ts";
import { attentionOnBlocked, type Notifier } from "../attention_notification/attention_notifier.ts";
import { closeItemIn } from "../attention_notification/closed_item.ts";
import { addBoardSend } from "../board_wake/board_sends.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { GateDecision, OrchestratorState } from "../steer_gate/steer_gate.ts";
import { givenArgs, lacksText, NO_TEXT } from "../team_lead_board/team_lead_board.ts";
import { REFUSED_DETAILS } from "../team_lead_oversight/refused_call_guard.ts";
import { type HeldPost, HeldPosts, holdPost } from "./held_post.ts";
import { claimedByPress } from "./press_held_post.ts";
import { type BoardPostArgs, runBoardPost } from "./run_board_post.ts";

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
export function postSummary(args: BoardPostArgs): string {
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

function checkedArgs(args: { action: string }, redact: (text: string) => string): BoardPostArgs {
	if (!ACTIONS.has(args.action)) throw new Error("board_post takes the action post, reply, or set_status.");
	if (lacksText(args)) throw new Error(NO_TEXT);
	return redactStrings(redact, args) as BoardPostArgs;
}

/**
 * Store the held post first, then open its attention item, so an open item always has its post. Answers the state of the post:
 * other than `held`, this task held it before and the engineer decided it since, so no item opens.
 */
async function hold(d: BoardPostDeps, decision: GateDecision, args: BoardPostArgs, api: ToolExecutionApi): Promise<HeldPost["state"]> {
	const harness = d.harness();
	const orchestratorId = String(api.conversationId);
	const held = await holdPost(
		harness,
		decision.actionHash,
		args,
		async (tx) => {
			const committed = await tx.doc(Committed, api.taskId);
			const before = committed.held === true;
			committed.held = true;
			return before;
		},
		api.conversationId === ROOT_CONVERSATION_ID ? undefined : orchestratorId,
	);
	if (held !== "held") return held;
	const onBlocked = attentionOnBlocked({ harness, state: d.state, notifier: d.notifier, steer: { text: postSummary(args), now: d.now }, orchestratorId });
	await onBlocked(decision);
	return held;
}

/**
 * What one `board_post` task did, so a rerun of that task knows it: `posted` is set in the commit of its post,
 * and `held` in the commit that holds its post.
 */
const Committed = defineDoc<{ posted: boolean; held?: boolean }>({
	kind: "priority.board_post_committed",
	version: 1,
	scope: "task",
	initial: () => ({ posted: false }),
	checkpointWhen: () => false,
});

const said = (value: string) => ({ output: [{ type: "text" as const, text: value }] });
/** A result that posts nothing and lets no retry post: the refused call guard counts it. */
const refused = (value: string) => ({ ...said(value), details: REFUSED_DETAILS });

const ON_BOARD = "Board post outcome: the engineer allowed this post. Do not post it again.";
const CLOSED = "Board post outcome: denied. The held post was closed with nothing posted, and it stays closed. Do not try again.";

/** A held post that this call must not post: the engineer already decided it. The message is the tool result. */
class Decided extends Error {}

/** The result of a call whose held post the engineer decided. */
const decided = (outcome: string) => (outcome === ON_BOARD ? said(outcome) : refused(outcome));

/** The held post with the action hash of a call, and its open item. */
type Earlier = { post: Readonly<HeldPost>; item: Readonly<AttentionItem> | undefined } | undefined;

async function earlierHold(harness: Harness, actionHash: string): Promise<Earlier> {
	const post = await harness.snapshot(HeldPosts, actionHash, BACKGROUND_CONTEXT);
	if (post === undefined) return undefined;
	return { post, item: await findAttention(harness, actionHash) };
}

/**
 * `api` with a commit that also marks this task as posted and records the send. A held post of the same text is posted by that commit
 * too, and its item retired, so no Allow posts it again. The commit throws `Decided` when an Allow or a Deny came first.
 */
function marking(api: ToolExecutionApi, args: BoardPostArgs, earlier: Earlier, heldByThisTask: boolean, now: () => number): ToolExecutionApi {
	const commit: ToolExecutionApi["commit"] = (change, ...rest) =>
		api.commit(async (tx) => {
			const held = earlier && (await tx.doc(HeldPosts, earlier.post.actionHash, earlier.post));
			if (held?.state === "held") {
				if (earlier?.item?.number !== undefined && (await claimedByPress(tx, held.actionHash, earlier.item.number))) throw new Decided(ON_BOARD);
			} else if (held && heldByThisTask) throw new Decided(held.state === "posted" ? ON_BOARD : CLOSED);
			const value = await change(tx);
			(await tx.doc(Committed, api.taskId)).posted = true;
			await addBoardSend(tx, { at: now(), kind: "board-post", by: "host", text: postSummary(args) });
			if (held?.state === "held") {
				held.state = "posted";
				await closeItemIn(tx, held.actionHash, earlier?.item, { reason: "allowed", by: "host", closedAt: now(), answer: "A later call posted the same text." });
			}
			return value;
		}, ...rest);
	return Object.assign(Object.create(api), { commit });
}

/**
 * The tool `board_post` of the orchestrator. The steer gate decides first: ALLOW posts, ASK holds the post and asks the engineer,
 * and DENY saves nothing. A DECIDE rule counts as ASK, and no decider is asked.
 */
export function boardPostTool(d: BoardPostDeps) {
	return defineTool({
		name: "board_post",
		description: "Post on the Agent board: a new post, a reply in a thread, or the status of a thread. A post that names a team lead in agents_to_notify wakes it. The steer gate decides first.",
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
			const args = checkedArgs(givenArgs(raw), d.redact);
			// A rerun after the commit of the post: Board answers from its receipt, and the gate must not decide again.
			const done = await d.harness().snapshot(Committed, api.taskId, context);
			if (done?.posted) return runBoardPost(d.board.tool, args, api, context);
			const heldByThisTask = done?.held === true;
			const decision = d.gate(args);
			const earlier = await earlierHold(d.harness(), decision.actionHash);
			// A rerun of a call whose held post the engineer decided meanwhile: the decision stands, whatever the gate says now.
			if (heldByThisTask && earlier && earlier.post.state !== "held") return decided(earlier.post.state === "posted" ? ON_BOARD : CLOSED);
			if (decision.verdict === "ALLOW") {
				try {
					return await runBoardPost(d.board.tool, args, marking(api, args, earlier, heldByThisTask, d.now), context);
				} catch (error) {
					if (error instanceof Decided) return decided(error.message);
					throw error;
				}
			}
			if (decision.verdict === "DENY") return refused(`Board post outcome: denied by the rule ${decision.ruleId}. Nothing was posted.`);
			const held = await hold(d, decision, args, api);
			if (held !== "held") return decided(held === "posted" ? ON_BOARD : CLOSED);
			return refused(`Board post outcome: held by the rule ${decision.ruleId}. Nothing was posted, and an attention item is open for the engineer. Do not try again.`);
		},
	});
}
