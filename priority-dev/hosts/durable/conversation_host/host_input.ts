import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";

/**
 * Hand one host input to the orchestrator. A busy orchestrator takes it after its current answer; an idle one wakes.
 * Durable keeps the first submission of a `requestId`, so a repeat admits nothing.
 */
export async function admitHostInput(harness: Harness, orchestratorId: string, text: string, requestId: string): Promise<void> {
	const conversation = await harness.conversation(Number(orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	if (conversation === undefined) throw new Error(`No orchestrator conversation ${orchestratorId}`);
	await conversation.submit({ type: "input", content: text, requestId, whenBusy: "followUp" }, BACKGROUND_CONTEXT);
}
