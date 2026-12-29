// An orchestrator model that answers each request with one short text or one planned tool call, keeps what each request held, and can be kept busy.
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { messageText } from "./scripted_model.ts";

/** `newest` is the newest message of one request, and `all` is every message of it, joined. */
export type ModelRequest = { newest: string; all: string };

export function gatedModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const requests: ModelRequest[] = [];
	let gate = Promise.resolve();
	let open = () => {};
	let planned: Parameters<typeof fauxToolCall> | undefined;
	const router: FauxResponseFactory = async ({ messages }) => {
		const texts = messages.filter((message) => message.role !== "system").map((message) => messageText(message));
		requests.push({ newest: texts.at(-1) ?? "", all: texts.join("\n") });
		await gate;
		const call = planned;
		planned = undefined;
		return call ? fauxAssistantMessage(fauxToolCall(...call), { stopReason: "toolUse" }) : fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 60 }, () => router));
	return {
		models,
		requests,
		/** Each answer from now on waits for `release`. */
		hold() {
			const held = Promise.withResolvers<void>();
			gate = held.promise;
			open = held.resolve;
		},
		release: () => open(),
		/** The next answer is this tool call, so the turn goes on to one more request. */
		callNext: (...call: Parameters<typeof fauxToolCall>) => void (planned = call),
	};
}
