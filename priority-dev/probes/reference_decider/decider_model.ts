// The model of the reference decider: the default model name, and a client that holds one model name.
// The key comes from OLLAMA_API_KEY in the process environment, through the client of the answer-quality probe. Nothing here reads, prints, or stores it.
import { modelClient, type ModelClient } from "../answer_quality/ollama_client.ts";

export type { ModelClient };

/** The default decider model on Ollama Cloud: the one that allowed a correct steer in the slice 6 live run. The `ollama/` prefix is optional, because the client removes it. */
export const DEFAULT_DECIDER_MODEL = "ollama/gemma4:31b";

/** The decider model on Ollama Cloud. The client always asks `name`, and ignores the model argument of `complete`, which `decide` sets to a fixed label. */
export function deciderModel(name: string = DEFAULT_DECIDER_MODEL): ModelClient {
	const cloud = modelClient();
	return { complete: (_label, prompt) => cloud.complete(name, prompt) };
}
