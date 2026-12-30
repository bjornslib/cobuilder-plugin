// The check of a model name before a save of the config file (ADR-0060).
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { modelRef } from "../conversation_host/orchestrator_model.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { checkModel } from "../stop_delivery/model_check.ts";
import type { ModelField } from "./config_file.ts";

/** The cause that refuses `model` for `field`, or null when the host can run it. */
export type ModelCheck = (field: ModelField, model: string) => Promise<string | null>;

/** The providers that the orchestrator can use (conversation_host/orchestrator_model.ts), each with the variable of its key. */
const ORCHESTRATOR_KEYS: Record<string, string> = { nvidia: "NVIDIA_API_KEY", openrouter: "OPENROUTER_API_KEY", ollama: "OLLAMA_API_KEY" };

function orchestratorCause(model: string, env: Record<string, string | undefined>): string | null {
	const { provider } = modelRef(model);
	const key = Object.hasOwn(ORCHESTRATOR_KEYS, provider) ? ORCHESTRATOR_KEYS[provider] : undefined;
	if (key === undefined) return `The orchestrator cannot use the provider ${provider}. Use nvidia, openrouter, or ollama.`;
	return env[key] ? null : `This host has no ${key} for the provider ${provider}.`;
}

/** `env`: the environment of this host, for the key of the orchestrator model. The other fields ask the model list on the team lead machine, with the model keys only. A sub agent model must be on the list of the coding harness itself. */
export function openModelCheck(o: { ports: ProcessPort; codingHarness: CodingHarnessAdapter; launch?: LaunchOptions; env: Record<string, string | undefined> }): ModelCheck {
	return async (field, model) => {
		try {
			if (field === "orchestrator") return orchestratorCause(model, o.env);
			await checkModel({ ports: o.ports, codingHarness: o.codingHarness, model, launch: o.launch, names: [], outcome: "nothing was saved", harnessListOnly: field === "subAgent" });
			return null;
		} catch (error) {
			return error instanceof Error ? error.message : String(error);
		}
	};
}
