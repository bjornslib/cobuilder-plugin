import { randomUUID } from "node:crypto";
import type { JsonObject, Message } from "@earendil-works/pi-ai";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";

/** The model of each seat. Its provider id is its own, so it never takes the place of a provider of the host. */
export const SEAT_MODEL = { provider: "board-bridge", modelId: "bridge" };

/** The prefix of the input that carries the arguments of one board call to the bridge model. */
export const BOARD_CALL = "BOARD_CALL ";

/** Follows BOARD_CALL for the post of `raise_blocker`. The host alone writes it; the arguments of a team lead start with "{". */
export const BLOCKER_MARK = "BLOCKER ";

/** The start of the id of the tool call that raises a blocker. */
export const BLOCKER_CALL_ID = "raise_blocker:";

const textOf = (message: Message) =>
	message.role === "system" ? "" : typeof message.content === "string" ? message.content : message.content.map((block) => (block.type === "text" ? block.text : "")).join("");

/** A model that calls no provider: one `board` call for each BOARD_CALL input, then one short text for its result. */
function bridgeModels(): Models {
	const faux = fauxProvider({ provider: SEAT_MODEL.provider, models: [{ id: SEAT_MODEL.modelId }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const answer: FauxResponseFactory = async ({ messages }) => {
		// Each request queues the next one, so a long-lived host never runs out of responses.
		faux.appendResponses([answer]);
		// A Board notice may follow the input, so look for the input or the result, not for the last message.
		const last = [...messages].reverse().find((message) => message.role === "toolResult" || (message.role === "user" && textOf(message).startsWith(BOARD_CALL)));
		if (last?.role !== "user") return fauxAssistantMessage(fauxText("Board call done."));
		const call = textOf(last).slice(BOARD_CALL.length);
		const blocker = call.startsWith(BLOCKER_MARK);
		const args = JSON.parse(blocker ? call.slice(BLOCKER_MARK.length) : call) as JsonObject;
		return fauxAssistantMessage(fauxToolCall("board", args, blocker ? { id: `${BLOCKER_CALL_ID}${randomUUID()}` } : {}), { stopReason: "toolUse" });
	};
	faux.setResponses([answer]);
	return models;
}

/** `models` with the seat model beside its own: each request for another provider goes to `models` unchanged. */
export function withSeatModel(models: Models): Models {
	const bridge = bridgeModels();
	const of = (provider: string) => (provider === SEAT_MODEL.provider ? bridge : models);
	const routed: Partial<Models> = {
		getModel: (provider, id) => of(provider).getModel(provider, id),
		getModelOfType: (type, provider, id) => of(provider).getModelOfType(type, provider, id),
		streamSimple: (model, context, options) => of(model.provider).streamSimple(model, context, options),
		completeSimple: (model, context, options) => of(model.provider).completeSimple(model, context, options),
	};
	return new Proxy(models, {
		get(target, name) {
			if (name in routed) return routed[name as keyof Models];
			const member: unknown = Reflect.get(target, name, target);
			return typeof member === "function" ? member.bind(target) : member;
		},
	});
}
