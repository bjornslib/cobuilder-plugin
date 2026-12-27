import type { Message } from "@earendil-works/pi-ai";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { messageText } from "./scripted_model.ts";

/** What the orchestrator model sees of one stop: the fields of the `<team-lead-data>` block that a steer call needs. */
export type SeenStop = { childId: string; leafId: string; readingHash: string; block: string };

/** The tool call that the model makes for a stop. `undefined` makes the model only answer in text. */
export type PlannedCall = { name: "steer_team_lead" | "session_transcript" | "restart_team_lead"; args: Record<string, unknown> } | undefined;

export type SteeringModel = {
	models: Models;
	/** One entry per model request: the text of the newest message, its role, and the names of the tools that the request offered. */
	calls: { lastText: string; lastRole: string; toolNames: string[] }[];
};

const DATA_BLOCK = /<team-lead-data childId="([^"]*)">\nsessionId: [^\n]*\nleafId: ([^\n]*)\nreadingHash: ([^\n]*)\n/;

/** The stop that a host input shows, or undefined when the text holds no child reading block. */
export function seenStop(text: string): SeenStop | undefined {
	const found = DATA_BLOCK.exec(text);
	return found === null ? undefined : { childId: found[1] as string, leafId: found[2] as string, readingHash: found[3] as string, block: text };
}

function toolNamesOf(messages: Message[]): string[] {
	const names = new Set<string>();
	for (const message of messages) {
		if (message.role === "system") for (const tool of message.toolsAdded ?? []) names.add(tool.name);
	}
	return [...names];
}

/**
 * An offline orchestrator model. On a host input that holds a child reading block, it asks `plan` what to do for the stop that the block shows:
 * a tool call, or `undefined` for a plain text answer. After a tool result it answers "Tool result: <text>". Any other input gets "Heard".
 * `plan` runs once for each model request that shows a stop, in order.
 */
export function steeringModel(plan: (stop: SeenStop, index: number) => PlannedCall): SteeringModel {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const calls: SteeringModel["calls"] = [];
	let stops = 0;

	const router: FauxResponseFactory = async (context) => {
		const last = [...context.messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		calls.push({ lastText: text, lastRole: last?.role ?? "none", toolNames: toolNamesOf(context.messages) });
		if (last?.role === "toolResult") {
			const blocks = last.content.map((block) => (block.type === "text" ? block.text : "")).join("");
			return fauxAssistantMessage(fauxText(`Tool result: ${blocks}`));
		}
		const stop = seenStop(text);
		if (stop === undefined) return fauxAssistantMessage(fauxText("Heard"));
		const call = plan(stop, stops++);
		if (call === undefined) return fauxAssistantMessage(fauxText("Stop noted"));
		return fauxAssistantMessage(fauxToolCall(call.name, call.args), { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 60 }, () => router));
	return { models, calls };
}
