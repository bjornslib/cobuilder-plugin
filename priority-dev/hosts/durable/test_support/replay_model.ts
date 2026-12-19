import type { Message } from "@earendil-works/pi-ai";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { WEB_ANSWER_INTRO } from "../engineer_channels/web_channel.ts";
import { messageText } from "./scripted_model.ts";
import { seenStop } from "./steering_model.ts";
import type { GoalCall } from "./goal_model.ts";

/** An offline orchestrator model for a replay. Each request gives one row: the newest message, its role, and the tools that the request offered. */
export type ReplayModel = {
	models: Models;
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
 * An offline orchestrator model that answers the goal and the stops of a replay.
 *   - a web answer (the goal): the tool calls of `onGoal(goal, index)`, all in one answer; an empty list answers "Goal noted"
 *   - a child reading block (a stop): the text "Stop noted"
 *   - a tool result: "Tool result: <text>"; any other input: "Heard"
 */
export function replayModel(onGoal: (goal: string, index: number) => GoalCall[]): ReplayModel {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const calls: ReplayModel["calls"] = [];
	let goals = 0;

	const router: FauxResponseFactory = async (context) => {
		const last = [...context.messages].reverse().find((message) => message.role !== "system");
		const text = last?.role === "toolResult" ? last.content.map((block) => (block.type === "text" ? block.text : "")).join("") : messageText(last);
		calls.push({ lastText: text, lastRole: last?.role ?? "none", toolNames: toolNamesOf(context.messages) });
		if (last?.role === "toolResult") return fauxAssistantMessage(fauxText(`Tool result: ${text}`));
		const at = text.indexOf(`${WEB_ANSWER_INTRO}: `);
		if (at !== -1) {
			const planned = onGoal(text.slice(at + WEB_ANSWER_INTRO.length + 2), goals++);
			if (planned.length === 0) return fauxAssistantMessage(fauxText("Goal noted"));
			return fauxAssistantMessage(
				planned.map((call) => fauxToolCall(call.name, call.args)),
				{ stopReason: "toolUse" },
			);
		}
		if (seenStop(text) !== undefined) return fauxAssistantMessage(fauxText("Stop noted"));
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 60 }, () => router));
	return { models, calls };
}

/** The clock of a replay that runs in real time. */
export const realClock = {
	now: () => Date.now(),
	sleep(ms: number): Promise<void> {
		const { promise, resolve } = Promise.withResolvers<void>();
		setTimeout(resolve, ms);
		return promise;
	},
};
