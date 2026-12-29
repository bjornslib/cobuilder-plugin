// An orchestrator model that calls the tools that a test names: one assistant turn with all the calls of an input "CALL <json>".
// It imports no test runner.
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { messageText } from "./scripted_model.ts";

export type ToolCall = { name: "steer_team_lead" | "restart_team_lead" | "session_transcript" | "inspect_workspace"; args: Record<string, unknown> };

export function toolCallModels() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const router: FauxResponseFactory = async ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role !== "user" || !text.startsWith("CALL ")) return fauxAssistantMessage(fauxText("Heard"));
		const calls = JSON.parse(text.slice(5)) as ToolCall[];
		return fauxAssistantMessage(
			calls.map((call) => fauxToolCall(call.name, call.args)),
			{ stopReason: "toolUse" },
		);
	};
	faux.setResponses(Array.from({ length: 100 }, () => router));
	return models;
}
