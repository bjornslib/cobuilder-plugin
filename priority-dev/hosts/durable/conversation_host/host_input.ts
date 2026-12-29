import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness, InputEntry } from "@earendil-works/pi-durable";

async function orchestratorOf(harness: Harness, orchestratorId: string) {
	const conversation = await harness.conversation(Number(orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	if (conversation === undefined) throw new Error(`No orchestrator conversation ${orchestratorId}`);
	return conversation;
}

/**
 * Hand one host input to the orchestrator. A busy orchestrator takes it after its current answer; an idle one wakes.
 * Durable keeps the first submission of a `requestId`, so a repeat admits nothing. `entry` is set for a message of the engineer only.
 */
export async function admitHostInput(harness: Harness, orchestratorId: string, text: string, requestId: string, entry?: InputEntry): Promise<void> {
	const conversation = await orchestratorOf(harness, orchestratorId);
	await conversation.submit({ type: "input", content: text, requestId, whenBusy: "followUp", ...(entry === undefined ? {} : { entry }) }, BACKGROUND_CONTEXT);
}

/**
 * Add one host record to the orchestrator conversation. It starts no turn: a busy orchestrator takes it at its next boundary, and an idle one
 * reads it with its next input. Durable keeps the first record of a `requestId`. With no `message` the record only takes that id, and the model sees nothing.
 */
export async function noteHostRecord(harness: Harness, orchestratorId: string, requestId: string, message?: { text: string; at: number }): Promise<void> {
	const conversation = await orchestratorOf(harness, orchestratorId);
	const model = message === undefined ? {} : { model: [{ role: "user" as const, content: message.text, timestamp: message.at }] };
	await conversation.submit({ type: "write", entry: { kind: "priority.stop_reading", ...model }, requestId }, BACKGROUND_CONTEXT);
}
