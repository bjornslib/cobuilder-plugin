// One orchestrator input of `toolCallModels`, and the text of the results of its calls.
import { randomUUID } from "node:crypto";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { messageText } from "./scripted_model.ts";
import type { ToolCall } from "./tool_call_model.ts";
import { context } from "./transcript_reader.ts";

/** The result text of each call, by the name of its tool. */
export async function callTools(h: { harness: Harness; orchestratorId: string }, calls: ToolCall[]): Promise<Map<string, string>> {
	const conversation = (await h.harness.conversation(Number(h.orchestratorId) as ConversationId, context))!;
	const results = async () => (await conversation.context(context)).messages.filter((message) => message.role === "toolResult");
	const before = (await results()).length;
	const submission = await conversation.submit({ type: "input", content: `CALL ${JSON.stringify(calls)}`, requestId: randomUUID(), whenBusy: "followUp" }, context);
	await submission.wait(context);
	return new Map((await results()).slice(before).map((message) => [(message as { toolName: string }).toolName, messageText(message)]));
}
