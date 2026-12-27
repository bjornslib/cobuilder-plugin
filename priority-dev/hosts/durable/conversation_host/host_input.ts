import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness, InputEntry } from "@earendil-works/pi-durable";

/**
 * Hand one host input to the orchestrator. A busy orchestrator takes it after its current answer; an idle one wakes.
 * Durable keeps the first submission of a `requestId`, so a repeat admits nothing. `entry` is set for an input of the engineer only.
 */
export async function admitHostInput(harness: Harness, orchestratorId: string, text: string, requestId: string, entry?: InputEntry): Promise<void> {
	const conversation = await harness.conversation(Number(orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	if (conversation === undefined) throw new Error(`No orchestrator conversation ${orchestratorId}`);
	await conversation.submit({ type: "input", content: text, requestId, whenBusy: "followUp", ...(entry === undefined ? {} : { entry }) }, BACKGROUND_CONTEXT);
}
