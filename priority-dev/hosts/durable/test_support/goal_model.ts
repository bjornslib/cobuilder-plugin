import type { Message } from "@earendil-works/pi-ai";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { messageText } from "./scripted_model.ts";
import { type SeenStop, seenStop } from "./steering_model.ts";

/** The text after which a host input holds a goal of the engineer. */
export const GOAL_INTRO = "Goal: ";

/** One tool call of the orchestrator model. */
export type GoalCall = { name: string; args: Record<string, unknown> };

export type GoalModel = {
	models: Models;
	/** One entry per model request: the text of the newest message, its role, and the names of the tools that the request offered. */
	calls: { lastText: string; lastRole: string; toolNames: string[] }[];
};

function toolNamesOf(messages: Message[]): string[] {
	const names = new Set<string>();
	for (const message of messages) {
		if (message.role === "system") for (const tool of message.toolsAdded ?? []) names.add(tool.name);
	}
	return [...names];
}

/**
 * An offline orchestrator model for a goal of the engineer.
 *   - a host input that holds GOAL_INTRO: the tool calls of `onGoal(goal)`, all in one answer (an empty list answers in text)
 *   - a host input with a child reading block: the tool call of `onStop(stop, index)`, or a text answer when it gives undefined
 *   - a tool result: "Tool result: <text>"; any other input: "Heard"
 */
export function goalModel(plan: { onGoal(goal: string, index: number): GoalCall[]; onStop?(stop: SeenStop, index: number): GoalCall | undefined }): GoalModel {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const calls: GoalModel["calls"] = [];
	let goals = 0;
	let stops = 0;

	const router: FauxResponseFactory = async (context) => {
		const last = [...context.messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		calls.push({ lastText: text, lastRole: last?.role ?? "none", toolNames: toolNamesOf(context.messages) });
		if (last?.role === "toolResult") return fauxAssistantMessage(fauxText(`Tool result: ${text}`));
		const stop = seenStop(text);
		if (stop !== undefined) {
			const call = plan.onStop?.(stop, stops++);
			return call === undefined ? fauxAssistantMessage(fauxText("Stop noted")) : fauxAssistantMessage(fauxToolCall(call.name, call.args), { stopReason: "toolUse" });
		}
		const at = text.indexOf(GOAL_INTRO);
		if (at === -1) return fauxAssistantMessage(fauxText("Heard"));
		const planned = plan.onGoal(text.slice(at + GOAL_INTRO.length), goals++);
		if (planned.length === 0) return fauxAssistantMessage(fauxText("Goal noted"));
		return fauxAssistantMessage(
			planned.map((call) => fauxToolCall(call.name, call.args)),
			{ stopReason: "toolUse" },
		);
	};
	faux.setResponses(Array.from({ length: 60 }, () => router));
	return { models, calls };
}
