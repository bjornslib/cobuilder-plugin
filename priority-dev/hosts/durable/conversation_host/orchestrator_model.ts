import { type AssistantMessage, createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { allProviders, getProvider, openRouterIgnore } from "../provider_registry/provider_registry.ts";

/** A model string split in its two parts: `provider/modelId`, where the model id may hold more slashes. */
export type ModelRef = { provider: string; modelId: string };

export { openRouterIgnore };

export function modelRef(model: string): ModelRef {
	const split = model.indexOf("/");
	if (split <= 0 || split === model.length - 1) throw new Error(`model must be "provider/modelId", got "${model}"`);
	return { provider: model.slice(0, split), modelId: model.slice(split + 1) };
}

/**
 * The real models of the host. The provider prefix of each model string picks the provider from provider_registry,
 * which builds the pi-ai provider for the requested model ids.
 */
export function realModels(refs: ModelRef[]): Models {
	const models = createModels();
	for (const provider of new Set(refs.map((ref) => ref.provider))) {
		const ids = [...new Set(refs.filter((ref) => ref.provider === provider).map((ref) => ref.modelId))];
		const definition = getProvider(provider);
		if (definition === undefined) {
			const supported = allProviders().map((entry) => entry.id).join(", ");
			throw new Error(`no real provider for "${provider}"; pass \`models\` or use ${supported}`);
		}
		models.setProvider(definition.buildPiAiProvider(ids));
	}
	return models;
}

const zeroUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };

/** Wrap `models` so `streamSimple` resolves immediately with an aborted message when `options.signal` aborts, even if the underlying stream blocks. */
export function abortableModels(models: Models): Models {
	const streamSimple: Models["streamSimple"] = (model, context, options) => {
		const inner = models.streamSimple(model, context, options);
		const signal = options?.signal;
		if (signal === undefined) return inner;
		const shown = createAssistantMessageEventStream();
		const finishAbort = () => {
			const aborted: AssistantMessage = { role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id, usage: zeroUsage, stopReason: "aborted", errorMessage: "Request was aborted", timestamp: Date.now() };
			shown.push({ type: "error", reason: "aborted", error: aborted });
			shown.end(aborted);
		};
		if (signal.aborted) {
			finishAbort();
			return shown;
		}
		signal.addEventListener("abort", finishAbort, { once: true });
		void (async () => {
			try {
				for await (const event of inner) shown.push(event);
				shown.end(await inner.result());
			} catch (error) {
				const failed: AssistantMessage = { role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id, usage: zeroUsage, stopReason: "error", errorMessage: error instanceof Error ? error.message : String(error), timestamp: Date.now() };
				shown.push({ type: "error", reason: "error", error: failed });
				shown.end(failed);
			} finally {
				signal.removeEventListener("abort", finishAbort);
			}
		})();
		return shown;
	};
	const completeSimple: Models["completeSimple"] = (model, context, options) => streamSimple(model, context, options).result();
	return new Proxy(models, {
		get(target, name) {
			if (name === "streamSimple") return streamSimple;
			if (name === "completeSimple") return completeSimple;
			const member: unknown = Reflect.get(target, name, target);
			return typeof member === "function" ? member.bind(target) : member;
		},
	});
}
