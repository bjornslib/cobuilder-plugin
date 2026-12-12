import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { nvidiaProvider } from "@earendil-works/pi-ai/providers/nvidia";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import { createRegistry, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createAgents } from "@howaboua/pi-durable-agents";

const ORCHESTRATOR_INSTRUCTIONS =
	"You are the orchestrator. To delegate work, call the `agents` tool once with exactly these fields: " +
	'action "spawn", agent_type "team_lead", label (a short name), message (the task), blocking false. ' +
	"Do not call `agents` with any other action. " +
	"When an [Agent result] report arrives, answer it in one short sentence. Answer any other input in one short sentence.";

const TEAM_LEAD_INSTRUCTIONS = "You are a team lead. Do the task you receive and answer with its result in one short sentence.";

/** `provider/modelId`, where the model id may hold more slashes. */
function modelRef(model: string): { provider: string; modelId: string } {
	const split = model.indexOf("/");
	if (split <= 0 || split === model.length - 1) throw new Error(`model must be "provider/modelId", got "${model}"`);
	return { provider: model.slice(0, split), modelId: model.slice(split + 1) };
}

/** The real models of the host. The provider of the model string picks the pi-ai provider, which reads its key from the environment. */
function realModels(provider: string): Models {
	const models = createModels();
	if (provider === "nvidia") models.setProvider(nvidiaProvider()); // NVIDIA_API_KEY
	else if (provider === "openrouter") models.setProvider(openrouterProvider()); // OPENROUTER_API_KEY
	else throw new Error(`no real provider for "${provider}"; pass \`models\` or use nvidia or openrouter`);
	return models;
}

/**
 * Open one Durable host on a SQLite store file. It holds one orchestrator conversation that can spawn `team_lead`
 * conversations through Agents. `models` is a test seam; omitted, the host builds the real ones for the provider of `model`.
 */
export async function startHost(opts: {
	storeFile: string;
	model: string;
	models?: Models;
}): Promise<{ harness: Harness; orchestratorId: string }> {
	const model = modelRef(opts.model);
	const agents = createAgents({
		profiles: {
			team_lead: {
				description: "A team lead that does one delegated task and reports its result.",
				agent: { instructions: TEAM_LEAD_INSTRUCTIONS },
			},
		},
	});
	const registry = createRegistry();
	registry.install(agents.extension);
	const storage = await openNodeSqliteStorage(opts.storeFile);
	const harness = await Harness.open(storage, { models: opts.models ?? realModels(model.provider), registry }, BACKGROUND_CONTEXT);
	agents.bind(harness, storage);
	const root = await harness.root(BACKGROUND_CONTEXT, {
		agent: { model, extensions: [agents.extension], instructions: ORCHESTRATOR_INSTRUCTIONS },
	});
	harness.resume();
	return { harness, orchestratorId: String(root.id) };
}
