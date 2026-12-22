import type { JsonObject, Message } from "@earendil-works/pi-ai";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import {
	fauxAssistantMessage,
	fauxProvider,
	fauxText,
	fauxToolCall,
	type FauxResponseFactory,
} from "@earendil-works/pi-ai/providers/faux";

/** The prefix of the one input line that carries a board call to the bridge model. */
export const BOARD_REQUEST_PREFIX = "BOARD_CALL ";

export function messageText(message: Message | undefined): string {
	if (message === undefined) return "";
	if (message.role === "assistant") {
		return message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
	}
	if (message.role === "user") {
		return typeof message.content === "string"
			? message.content
			: message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
	}
	return JSON.stringify(message.content);
}

/** The instructions Durable gives a model: system messages hold sections as key to text, not in `content`. */
function systemTextOf(messages: Message[]): string {
	const parts: string[] = [];
	for (const message of messages) {
		if (message.role !== "system") continue;
		if (typeof message.content === "string") parts.push(message.content);
		if ("sections" in message && typeof message.sections === "object" && message.sections !== null) {
			for (const value of Object.values(message.sections)) {
				if (typeof value === "string") parts.push(value);
			}
		}
	}
	return parts.join("\n");
}

export type BridgeModel = {
	models: Models;
	/** The system prompt of every model request, in order. A record read uses it for the Board hooks fact. */
	systemPrompts: string[];
};

/**
 * The deterministic bridge model of the seats and the orchestrator. It calls no provider and makes one board tool call per BOARD_CALL input:
 *   - the tool result of that call: one short text that ends the turn
 *   - a `BOARD_CALL {"id", "args"}` input: `beforeBoardCall` with the id, then one `board` tool call with the arguments
 *   - any other input: one short text
 */
export function bridgeModel(beforeBoardCall?: (requestId: string) => void | Promise<void>): BridgeModel {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "bridge" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const systemPrompts: string[] = [];
	const router: FauxResponseFactory = async (context) => {
		// Each request queues the next step, so a long-lived host never runs out of responses.
		faux.appendResponses([router]);
		systemPrompts.push(systemTextOf(context.messages));
		const last = [...context.messages].reverse().find((message) => message.role !== "system");
		if (last?.role === "toolResult") return fauxAssistantMessage(fauxText("Board call done."));
		const text = messageText(last);
		if (text.startsWith(BOARD_REQUEST_PREFIX)) {
			const { id, args } = JSON.parse(text.slice(BOARD_REQUEST_PREFIX.length)) as { id: string; args: JsonObject };
			await beforeBoardCall?.(id);
			return fauxAssistantMessage(fauxToolCall("board", args), { stopReason: "toolUse" });
		}
		return fauxAssistantMessage(fauxText("Heard."));
	};
	faux.setResponses([router]);
	return { models, systemPrompts };
}
