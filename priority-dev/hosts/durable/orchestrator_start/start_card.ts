// Start cards for proposing and confirming co-orchestrators (chief-orchestrator/C1 slice 2).
import { createHash } from "node:crypto";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness } from "@earendil-works/pi-durable";
import { inertText } from "../engineer_channels/inert_text.ts";
import { isRepoName } from "../host_config/config_file.ts";
import type { ModelCheck } from "../host_config/model_check.ts";
import { TOKEN_NAME } from "../repo_workspace/repo_git.ts";
import { SECRET_NAME } from "../secret_sharing/secret_vault.ts";

export const START_CARD_KIND = "priority.start_cards";

export type StartCard = {
	version: 1;
	cardId: string;
	name: string;
	goal: string;
	number: number;
	repo?: string;
	secrets: string[];
	orchestratorModel: string;
	teamLeadModel: string;
};

export type StartCardState = "open" | "started" | "rejected";

export type StoredStartCard = StartCard & {
	state: StartCardState;
	createdAt?: number;
	closedAt?: number;
};

export type Proposal = {
	name: string;
	goal: string;
	repo?: string;
	secrets?: string[];
	orchestratorModel?: string;
	teamLeadModel?: string;
	shape?: string;
};

export type ProposalFaultOptions = {
	repos?: readonly string[];
	checkModel?: ModelCheck;
};

export const StartCards = defineDoc<{ cards: Record<string, StoredStartCard> }>({
	kind: START_CARD_KIND,
	version: 1,
	scope: "session",
	initial: () => ({ cards: {} }),
	checkpointWhen: () => false,
});

const CARD_NAME = /^[A-Za-z0-9_-]{1,32}$/;
const RESERVED_NAMES = new Set(["chief", "root", "orchestrator", "engineer"]);

/** List every open start card in card-number order. */
export async function openStartCards(harness: Harness): Promise<StoredStartCard[]> {
	const cards = (await harness.snapshot(StartCards, BACKGROUND_CONTEXT))?.cards ?? {};
	return Object.values(cards)
		.filter((card) => card.state === "open")
		.toSorted((a, b) => a.number - b.number);
}

/** Look up one stored start card by id. */
export async function findStartCard(harness: Harness, cardId: string): Promise<StoredStartCard | undefined> {
	return (await harness.snapshot(StartCards, BACKGROUND_CONTEXT))?.cards[cardId];
}

/** Deterministic SHA-256 hex digest of the canonical StartCard fields. */
export function cardHash(card: StartCard): string {
	return createHash("sha256")
		.update(JSON.stringify([card.version, card.cardId, card.name, card.goal, card.number, card.repo ?? null, card.secrets, card.orchestratorModel, card.teamLeadModel]))
		.digest("hex");
}

function nameOrGoalFault(proposal: Proposal, taken: Iterable<string>): string | undefined {
	if (typeof proposal.name !== "string" || !CARD_NAME.test(proposal.name)) {
		return 'An orchestrator name must be 1 to 32 letters, digits, "_" or "-".';
	}
	const lower = proposal.name.toLowerCase();
	if (RESERVED_NAMES.has(lower)) return `The name "${proposal.name}" is reserved.`;
	for (const name of taken) {
		if (name.toLowerCase() === lower) return `The name "${proposal.name}" is already taken.`;
	}
	if (typeof proposal.goal !== "string" || proposal.goal.trim() === "") return "The goal cannot be blank.";
	if (/(?:secret|repo):/.test(proposal.goal)) return 'The goal cannot hold "secret:" or "repo:". Pass them in their fields.';
	if (/^\s*Check:/m.test(proposal.goal)) return 'The goal cannot hold a line starting with "Check:".';
	return undefined;
}

/** Return the first validation fault for a co-orchestrator proposal, or undefined when valid. */
export async function proposalFault(proposal: Proposal, taken: Iterable<string>, options?: ProposalFaultOptions): Promise<string | undefined> {
	const baseFault = nameOrGoalFault(proposal, taken);
	if (baseFault !== undefined) return baseFault;
	for (const secret of proposal.secrets ?? []) {
		if (typeof secret !== "string" || !SECRET_NAME.test(secret)) return `Invalid secret name "${String(secret)}".`;
	}
	if (proposal.repo !== undefined) {
		if (!isRepoName(proposal.repo)) return `Repo "${proposal.repo}" must be owner/name.`;
		if (options?.repos !== undefined && options.repos.length > 0 && !options.repos.some((r) => r.toLowerCase() === proposal.repo!.toLowerCase())) {
			return `The repo list refuses ${proposal.repo}.`;
		}
	}
	if (options?.checkModel !== undefined) {
		if (proposal.orchestratorModel !== undefined) {
			const cause = await options.checkModel("orchestrator", proposal.orchestratorModel);
			if (cause !== null) return cause;
		}
		if (proposal.teamLeadModel !== undefined) {
			const cause = await options.checkModel("teamLead", proposal.teamLeadModel);
			if (cause !== null) return cause;
		}
	}
	return undefined;
}

/** Format the engineer-entry start message admitted when a start card is confirmed. */
export function startMessage(card: StartCard, intro: string): string {
	const lines = [`${intro}: Goal: ${inertText(card.goal)}`];
	if (card.repo !== undefined) lines.push(`repo:${card.repo}`);
	if (card.secrets.length > 0) lines.push(card.secrets.map((name) => `secret:${name}`).join(" "));
	return lines.join("\n");
}

/** Derive the secret names shown for a start card, adding GITHUB_PERSONAL_ACCESS_TOKEN when `repo` is set. */
export function cardSecrets(card: Pick<StartCard, "repo" | "secrets">): string[] {
	if (card.repo === undefined || card.secrets.includes(TOKEN_NAME)) return [...card.secrets];
	return [...card.secrets, TOKEN_NAME];
}
