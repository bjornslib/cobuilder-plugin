// What a host does about the calls of an earlier host, before it starts scheduling.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { seatConversations } from "../seat.ts";
import { seatCallStore } from "./seat_call_store.ts";

/**
 * Cancel the turns an earlier host left open. Durable runs an open turn again once scheduling starts,
 * so every task gets its abort mark first, while scheduling is still paused.
 */
async function cancelOpenTurns(harness: Harness, conversationIds: ConversationId[]): Promise<void> {
	const { tasks } = await harness.inspect(BACKGROUND_CONTEXT);
	const open = tasks.filter(({ record }) => conversationIds.some((id) => id === record.conversationId));
	for (const { record } of open) await harness.abortTask(record.id, BACKGROUND_CONTEXT);
	for (const id of new Set(open.map(({ record }) => record.conversationId!))) {
		const conversation = await harness.conversation(id, BACKGROUND_CONTEXT);
		// Withdraws the queued inputs too, and waits until the abort handlers ran.
		await conversation!.abort(BACKGROUND_CONTEXT);
	}
}

/** No interrupted call runs again: each one gets a pending outcome, and each open seat turn is cancelled. Call it before `harness.resume()`. */
export async function endInterruptedCalls(harness: Harness): Promise<void> {
	await seatCallStore(harness).restartWrite();
	await cancelOpenTurns(harness, await seatConversations(harness));
}
