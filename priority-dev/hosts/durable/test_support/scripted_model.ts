import { createModels, type Models } from "@earendil-works/pi-ai/models";
import {
	fauxAssistantMessage,
	fauxProvider,
	fauxText,
	fauxToolCall,
	type FauxResponseFactory,
} from "@earendil-works/pi-ai/providers/faux";
import type { Message } from "@earendil-works/pi-ai";

/** The model string that `startHost` receives in every test: `provider/modelId`. */
export const SCRIPTED_MODEL = "faux/scripted";

/** The phrase that makes the orchestrator spawn a team lead. */
export const DELEGATE_PHRASE = "delegate the build check";
/** The phrase that the team lead answers with, and that an Agents report carries back. */
export const TEAM_LEAD_ANSWER = "build is green";

/** How Agents 0.13.0 opens the first input of a spawned team lead. */
export const TASK_INTRO = "[Task from";

export type ModelCall = { lastText: string; lastRole: string; systemPrompt: string };

export type ScriptedModel = {
	models: Models;
	/** One entry per model request, in order: what the newest message of the transcript said. */
	calls: ModelCall[];
	/** Make the team lead wait before it answers. */
	holdTeamLead(): void;
	/** Let a held team lead answer. */
	releaseTeamLead(): void;
	/** Make the orchestrator wait before it answers an "[Agent result]" report. */
	holdOrchestratorReport(): void;
	/** Let a held orchestrator answer its report. */
	releaseOrchestratorReport(): void;
};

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

/** The instructions that Durable gives the model: a `system` message holds them in its `sections` (key to text), not in its `content`. */
export function systemTextOf(messages: Message[]): string {
	return messages
		.filter((message) => message.role === "system")
		.flatMap((message) => [typeof message.content === "string" ? message.content : "", ...Object.values((message as { sections?: Record<string, string> }).sections ?? {})])
		.join("\n");
}

/**
 * An offline model that answers from the newest message of a transcript.
 *   - a host input with DELEGATE_PHRASE: spawn a team lead through the `agents` tool
 *   - the tool result of that spawn: "Delegated."
 *   - a task that Agents hands to the team lead ("[Task from conversation N]\nTASK: ..."): the team lead answers TEAM_LEAD_ANSWER (after a hold, when one is set)
 *   - an "[Agent result]" input: "Report received."
 *   - any other input: "Heard: <text>"
 */
export function scriptedModel(): ScriptedModel {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const calls: ModelCall[] = [];
	let gate: Promise<void> | undefined;
	let open: (() => void) | undefined;
	let reportGate: Promise<void> | undefined;
	let openReport: (() => void) | undefined;

	const router: FauxResponseFactory = async (context) => {
		// Durable adds system notes to a transcript; the newest other message is what the model answers.
		const last = [...context.messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		calls.push({ lastText: text, lastRole: last?.role ?? "none", systemPrompt: systemTextOf(context.messages) });
		if (last?.role === "toolResult") return fauxAssistantMessage(fauxText("Delegated."));
		if (text.startsWith("[Agent result]")) {
			if (reportGate !== undefined) await reportGate;
			return fauxAssistantMessage(fauxText("Report received."));
		}
		if (text.startsWith(TASK_INTRO)) {
			if (gate !== undefined) await gate;
			return fauxAssistantMessage(fauxText(`Team lead says: ${TEAM_LEAD_ANSWER}`));
		}
		if (text.includes(DELEGATE_PHRASE)) {
			return fauxAssistantMessage(
				fauxToolCall("agents", {
					action: "spawn",
					agent_type: "team_lead",
					label: "Build check",
					message: "TASK: check the build and report",
					blocking: false,
				}),
				{ stopReason: "toolUse" },
			);
		}
		return fauxAssistantMessage(fauxText(`Heard: ${text}`));
	};
	// One router step answers one request; a test never needs more than this many.
	faux.setResponses(Array.from({ length: 60 }, () => router));

	return {
		models,
		calls,
		holdTeamLead() {
			gate = new Promise<void>((resolve) => {
				open = resolve;
			});
		},
		releaseTeamLead() {
			open?.();
			gate = undefined;
		},
		holdOrchestratorReport() {
			reportGate = new Promise<void>((resolve) => {
				openReport = resolve;
			});
		},
		releaseOrchestratorReport() {
			openReport?.();
			reportGate = undefined;
		},
	};
}
