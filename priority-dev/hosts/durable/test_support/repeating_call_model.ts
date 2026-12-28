// An offline model that makes the tool calls of a script, one call or one list of calls per request, whatever the results say. It serves a Pi session and a Durable host.
import { fauxAssistantMessage, fauxProvider, type FauxProviderHandle, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { messageText } from "./scripted_model.ts";

export type Call = { name: string; args: Record<string, unknown> };

export const times = (count: number, call: Call): Call[] => Array.from({ length: count }, () => call);

/** A user input that starts so is answered with text, and takes no call from the script. */
export const LATER = "later";

export type RepeatingCallModel = {
	faux: FauxProviderHandle;
	/** `requests` counts the requests that reach the model. `onRequest` runs before the answer to each, with its number and the text of the newest message. */
	state: { requests: number; onRequest?: (request: number, newest: string) => Promise<void> };
	/** Replace what is left of the script. */
	play(rounds: (Call | Call[])[]): void;
};

/**
 * Each request takes the next entry of the script, so a list makes its calls in one tool round; an empty script ends the run with a text answer. A request whose signal is already
 * aborted is never sent, so it does not count.
 */
export function repeatingCallModel(): RepeatingCallModel {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const script: (Call | Call[])[] = [];
	const state: RepeatingCallModel["state"] = { requests: 0 };
	const router: FauxResponseFactory = async (context, options) => {
		if (options?.signal?.aborted) return fauxAssistantMessage(fauxText("Not sent"));
		// Counted first: an optional call evaluates no argument when there is no function.
		const request = ++state.requests;
		const last = [...context.messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		await state.onRequest?.(request, text);
		if (last?.role === "user" && text.startsWith(LATER)) return fauxAssistantMessage(fauxText(`Heard: ${text}`));
		const next = script.shift();
		if (next === undefined) return fauxAssistantMessage(fauxText("Script done"));
		return fauxAssistantMessage([next].flat().map((call) => fauxToolCall(call.name, call.args)), { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 80 }, () => router));
	return {
		faux,
		state,
		play(rounds) {
			script.splice(0, script.length, ...rounds);
		},
	};
}
