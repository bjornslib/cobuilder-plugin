import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { BOARD_REQUEST_PREFIX } from "./bridge_model.ts";
import type { BoardArgs } from "./board_family_contract.ts";

/** The verdict of one board call: the tool result of this submission, or why there is none. */
export type CallOutcome =
	| { ok: true; text: string; details: unknown }
	| { ok: false; reason: string };

type CallTarget = { harness: Harness; conversationId: ConversationId; budgetMs?: number };

/** Submit one board call to a conversation and read the board tool result of that submission only. */
export async function executeBoardCall(target: CallTarget, requestId: string, args: BoardArgs): Promise<CallOutcome> {
	const conversation = await target.harness.conversation(target.conversationId, BACKGROUND_CONTEXT);
	if (conversation === undefined) return { ok: false, reason: "the conversation does not exist" };
	const submission = await conversation.submit(
		{ type: "input", content: BOARD_REQUEST_PREFIX + JSON.stringify({ id: requestId, args }), requestId, whenBusy: "followUp" },
		BACKGROUND_CONTEXT,
	);
	const settled = submission.wait(BACKGROUND_CONTEXT);
	const record = target.budgetMs === undefined ? await settled : await withinBudget(settled, target.budgetMs);
	if (record === undefined) return { ok: false, reason: "the call did not end within the budget" };
	if (record.status !== "done" || record.type !== "input") {
		return { ok: false, reason: `the turn failed: ${record.status === "unanswered" ? record.reason : record.status}` };
	}
	const view = await conversation.context(BACKGROUND_CONTEXT);
	// The entries after this input and before its answer belong to this call, so no earlier result can show here.
	const from = view.entries.findIndex((entry) => entry.id === record.entry);
	const to = view.entries.findIndex((entry) => entry.id === record.answer);
	const own = from === -1 || to === -1 ? [] : view.contributions.slice(from + 1, to).flat();
	const result = own.find((message) => message.role === "toolResult" && message.toolName === "board");
	if (result?.role !== "toolResult") return { ok: false, reason: "the turn answered with no board result" };
	const text = result.content.map((block) => (block.type === "text" ? block.text : "")).join("");
	return result.isError ? { ok: false, reason: text } : { ok: true, text, details: result.details };
}

/** The settled value of `wait`, or undefined when the budget ends first. */
export async function withinBudget<T>(wait: Promise<T>, budgetMs: number): Promise<T | undefined> {
	const budget = Promise.withResolvers<undefined>();
	const timer = setTimeout(() => budget.resolve(undefined), budgetMs);
	try {
		return await Promise.race([wait, budget.promise]);
	} finally {
		clearTimeout(timer);
	}
}

/** The bridge result of one board call: one quoted data block, as `contracts.md` names it. */
export function quoteBlock(leadId: string, args: BoardArgs, text: string, unread?: number): string {
	const thread = typeof args.thread_id === "string" ? args.thread_id : "";
	const attributes = [`lead="${leadId}"`, `thread="${thread}"`];
	if (unread !== undefined) attributes.push(`unread="${unread}"`);
	return `<board-data ${attributes.join(" ")}>\n${quoteJson(text)}\n</board-data>`;
}

/** JSON for a data block: with `<` and `>` escaped, the value cannot close the block. */
export function quoteJson(value: unknown): string {
	return JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
}
