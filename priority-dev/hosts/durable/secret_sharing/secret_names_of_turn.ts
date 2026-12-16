import type { Context } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { secretNames } from "./secret_vault.ts";

/** A team lead stop starts with this tag. Its text is never an engineer input, and its names are never used. */
const STOP_BLOCK = "<team-lead-data";

/**
 * The secret names of the engineer input that the orchestrator answers in this turn: the newest input of the conversation, when it is a goal, a web
 * answer, or a Telegram message. The newest input of a conversation that a team-lead stop holds gives no name, and no older input gives one.
 */
export async function secretNamesOfTurn(harness: Harness, conversationId: ConversationId, context: Context): Promise<string[]> {
	const conversation = await harness.conversation(conversationId, context);
	if (conversation === undefined) return [];
	const view = await conversation.context(context);
	const newest = [...view.messages].reverse().find((message) => message.role === "user");
	if (newest === undefined) return [];
	const text = typeof newest.content === "string" ? newest.content : newest.content.map((block) => (block.type === "text" ? block.text : "")).join("");
	return text.trimStart().startsWith(STOP_BLOCK) ? [] : secretNames(text);
}
