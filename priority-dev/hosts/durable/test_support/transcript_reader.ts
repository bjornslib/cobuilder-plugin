import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { LiveDoc } from "@earendil-works/pi-durable";
import { messageText } from "./scripted_model.ts";

export const context = BACKGROUND_CONTEXT;

export type Role = "user" | "assistant";

/** The text of each model-facing message of one conversation, in order, for one role. */
export async function textsOf(harness: Harness, id: string, role: Role): Promise<string[]> {
	const conversation = await harness.conversation(Number(id) as ConversationId, context);
	if (conversation === undefined) throw new Error(`No conversation ${id}`);
	const view = await conversation.context(context);
	return view.messages.filter((message) => message.role === role).map((message) => messageText(message));
}

/** True when the conversation has no run going. */
export async function isIdle(harness: Harness, id: string): Promise<boolean> {
	const live = await harness.snapshot(LiveDoc, Number(id) as ConversationId, context);
	return live?.run === undefined;
}

/** Poll until `check` holds. Return the last value of `check` so a failing test shows it. */
export async function waitUntil<T>(
	check: () => Promise<T>,
	holds: (value: T) => boolean,
	timeoutMs = 10_000,
): Promise<T> {
	const deadline = Date.now() + timeoutMs;
	let value = await check();
	while (!holds(value) && Date.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, 25));
		value = await check();
	}
	return value;
}
