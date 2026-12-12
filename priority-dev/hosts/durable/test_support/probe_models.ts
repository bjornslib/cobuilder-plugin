import type { Models } from "@earendil-works/pi-ai/models";
import { DELEGATE_PHRASE, SCRIPTED_MODEL, scriptedModel } from "./scripted_model.ts";

/**
 * The offline seam of `probes/host_survival/host_kill_and_restart.ts`. Set `PROBE_MODELS_MODULE` to the path of a module
 * with this export, and the probe runs on `model` and `models` instead of a real provider, and it sends `delegatePrompt`
 * as the host input that makes the orchestrator spawn a team lead. `holdTeamLead()` keeps the team lead at work until the
 * probe kills the process; a restarted process loads the module again and does not hold.
 */
export type ProbeModels = {
	model: string;
	models: Models;
	delegatePrompt: string;
	holdTeamLead(): void;
	releaseTeamLead(): void;
};

export function probeModels(): ProbeModels {
	const scripted = scriptedModel();
	return {
		model: SCRIPTED_MODEL,
		models: scripted.models,
		delegatePrompt: `Please ${DELEGATE_PHRASE} now`,
		holdTeamLead: scripted.holdTeamLead,
		releaseTeamLead: scripted.releaseTeamLead,
	};
}
