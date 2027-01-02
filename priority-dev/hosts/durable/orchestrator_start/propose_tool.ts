// The chief-only tool `propose_orchestrator` (chief-orchestrator/C1 slice 2).
import { randomUUID } from "node:crypto";
import { defineTool, type Harness } from "@earendil-works/pi-durable";
import { arr, obj, opt, str } from "@earendil-works/pi-schema";
import { nextItemNumber } from "../attention_notification/attention_item.ts";
import type { ConfigRead } from "../host_config/config_file.ts";
import type { ModelCheck } from "../host_config/model_check.ts";
import { DEFAULT_MODELS } from "../model_settings/host_models.ts";
import { openOrchestrators } from "../orchestrator_registry/orchestrator_records.ts";
import { cardHash, cardSecrets, openStartCards, proposalFault, type StartCard, StartCards } from "./start_card.ts";

export type ProposeToolDeps = {
	harness(): Harness;
	chiefId(): string;
	takenLeadNames(): Iterable<string>;
	readConfig(): Pick<ConfigRead, "config" | "error"> | undefined;
	defaultOrchestratorModel: string;
	checkModel?: ModelCheck;
	now(): number;
};

const PROPOSE_PARAMETERS = obj({
	name: str(),
	goal: str(),
	repo: opt(str()),
	secrets: opt(arr(str())),
	orchestratorModel: opt(str()),
	teamLeadModel: opt(str()),
	shape: opt(str()),
});

/** Build the `propose_orchestrator` tool, callable only by the chief orchestrator. */
export function proposeOrchestratorTool(d: ProposeToolDeps) {
	return defineTool({
		name: "propose_orchestrator",
		description: "Propose a co-orchestrator start card for engineer confirmation, with name, goal, and optional repo, secrets, orchestratorModel, teamLeadModel, and shape.",
		parameters: PROPOSE_PARAMETERS,
		replay: "unsafe",
		execute: async (args, api, context) => {
			const chiefId = d.chiefId();
			if (String(api.conversationId) !== chiefId) throw new Error("Only the chief orchestrator can propose a co-orchestrator.");
			const harness = d.harness();
			const read = d.readConfig();
			if (args.repo !== undefined && read?.error !== undefined) {
				throw new Error(`The repo list refuses ${args.repo}. The config file gives no entry: ${read.error}`);
			}
			const repos = read === undefined || read.config.repos.length === 0 ? undefined : [...read.config.repos, ...read.config.repoAccess.keys()];
			const taken = [
				...d.takenLeadNames(),
				...(await openOrchestrators(harness, chiefId)).map((o) => o.name),
				...(await openStartCards(harness)).map((c) => c.name),
			];
			const fault = await proposalFault(args, taken, {
				...(repos === undefined ? {} : { repos }),
				...(d.checkModel === undefined ? {} : { checkModel: d.checkModel }),
			});
			if (fault !== undefined) throw new Error(fault);

			const orchestratorModel = args.orchestratorModel ?? read?.config.models.orchestrator ?? d.defaultOrchestratorModel;
			const teamLeadModel = args.teamLeadModel ?? read?.config.models.teamLead ?? DEFAULT_MODELS.teamLead;
			const cardId = randomUUID();
			const card: StartCard = {
				version: 1,
				cardId,
				name: args.name,
				goal: args.goal,
				number: 0,
				...(args.repo === undefined ? {} : { repo: args.repo }),
				secrets: [...(args.secrets ?? [])],
				orchestratorModel,
				teamLeadModel,
			};
			await harness.commit(async (tx) => {
				card.number = await nextItemNumber(tx);
				(await tx.doc(StartCards)).cards[cardId] = { ...card, state: "open", createdAt: d.now() };
			}, context);
			const hash = cardHash(card);
			const summary = `Proposed start card #${card.number} (${card.name}, id ${cardId}, hash ${hash}, secrets: ${cardSecrets(card).join(", ") || "none"}). Waiting for engineer confirmation.`;
			return { output: [{ type: "text" as const, text: summary }], details: { cardId, hash, number: card.number } };
		},
	});
}
