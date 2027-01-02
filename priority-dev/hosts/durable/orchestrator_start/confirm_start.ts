// Confirm or reject a proposed co-orchestrator start card (chief-orchestrator/C1 slice 2).
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Harness, Transaction } from "@earendil-works/pi-durable";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { WEB_ANSWER_INTRO } from "../engineer_channels/web_channel.ts";
import { openOrchestratorRecords, openOrchestrators, OrchestratorRecords } from "../orchestrator_registry/orchestrator_records.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { cardHash, findStartCard, StartCards, startMessage, type StoredStartCard } from "./start_card.ts";

export type ConfirmOutcome = "started" | "already" | "rejected" | "stale" | "full" | "unknown";

class ConfirmAbortError extends Error {
	readonly outcome: ConfirmOutcome;
	constructor(outcome: ConfirmOutcome) {
		super(outcome);
		this.outcome = outcome;
	}
}

function maxCoOrchestrators(): number | undefined {
	const raw = process.env.PRIORITY_MAX_ORCHESTRATORS;
	if (raw === undefined || raw.trim() === "") return undefined;
	const cap = Number(raw);
	return Number.isInteger(cap) && cap >= 0 ? cap : undefined;
}

function precheckCard(card: StoredStartCard | undefined, hash: string): ConfirmOutcome | undefined {
	if (card === undefined) return "unknown";
	if (card.state !== "open") return "already";
	if (cardHash(card) !== hash) return "stale";
	return undefined;
}

async function rejectCard(host: OversightHost, cardId: string, hash: string): Promise<ConfirmOutcome> {
	return host.harness.commit(async (tx) => {
		const doc = await tx.doc(StartCards);
		const stored = doc.cards[cardId];
		const outcome = precheckCard(stored, hash);
		if (outcome !== undefined) return outcome;
		stored!.state = "rejected";
		stored!.closedAt = host.steering.now();
		return "rejected" as const;
	}, BACKGROUND_CONTEXT);
}

async function commitStart(
	tx: Transaction,
	conversationId: number,
	host: OversightHost,
	cardId: string,
	hash: string,
	cap: number | undefined,
): Promise<void> {
	const cardsDoc = await tx.doc(StartCards);
	const stored = cardsDoc.cards[cardId];
	const outcome = precheckCard(stored, hash);
	if (outcome !== undefined) throw new ConfirmAbortError(outcome);
	const recordsDoc = await tx.doc(OrchestratorRecords);
	const openCount = Object.values(recordsDoc.orchestrators).filter((r) => r.closedAs === undefined && r.orchestratorId !== host.orchestratorId).length;
	if (cap !== undefined && openCount >= cap) throw new ConfirmAbortError("full");
	const now = host.steering.now();
	stored!.state = "started";
	stored!.closedAt = now;
	const newId = String(conversationId);
	recordsDoc.orchestrators[newId] = {
		orchestratorId: newId,
		name: stored!.name,
		goal: stored!.goal,
		grant: { ...(stored!.repo === undefined ? {} : { repo: stored!.repo }), secrets: [...stored!.secrets] },
		startedBy: { kind: "card", cardId: stored!.cardId },
		orchestratorModel: stored!.orchestratorModel,
		teamLeadModel: stored!.teamLeadModel,
		startedAt: now,
	};
}

/** Confirm or reject a proposed start card once, creating the co-orchestrator conversation and admitting its start message on confirm. */
export async function confirmStartCard(
	host: OversightHost,
	o: { cardId: string; hash: string; decision: "confirm" | "reject" },
): Promise<ConfirmOutcome> {
	const existing = await findStartCard(host.harness, o.cardId);
	const early = precheckCard(existing, o.hash);
	if (early !== undefined) return early;
	if (o.decision === "reject") return rejectCard(host, o.cardId, o.hash);

	const cap = maxCoOrchestrators();
	if (cap !== undefined) {
		const openCo = (await openOrchestrators(host.harness, host.orchestratorId)).filter((x) => x.id !== host.orchestratorId);
		if (openCo.length >= cap) return "full";
	}
	if (host.coOrchestrator === undefined) throw new Error("Host does not support co-orchestrator creation.");

	let convId: string;
	try {
		convId = await host.coOrchestrator.create({
			model: existing!.orchestratorModel,
			init: (tx, conversationId) => commitStart(tx, Number(conversationId), host, o.cardId, o.hash, cap),
		});
	} catch (error) {
		if (error instanceof ConfirmAbortError) return error.outcome;
		throw error;
	}
	await admitHostInput(host.harness, convId, startMessage(existing!, WEB_ANSWER_INTRO), `start:${existing!.cardId}`, ENGINEER_ENTRY);
	return "started";
}

const OUTCOME_REASONS: Partial<Record<ConfirmOutcome, string>> = {
	full: "Maximum number of open co-orchestrators reached.",
	stale: "Start card changed or hash does not match.",
	already: "Already started.",
	unknown: "Start card not found.",
};

/** Return a clear human-readable reason for non-started/non-rejected confirm outcomes. */
export function startCardReason(outcome: ConfirmOutcome): string | undefined {
	return OUTCOME_REASONS[outcome];
}

/** Admit the start message once for any open card-started co-orchestrator whose host crashed before `admitHostInput`. */
export async function admitPendingCardStarts(harness: Harness, chiefId: string): Promise<void> {
	for (const record of await openOrchestratorRecords(harness, chiefId)) {
		if (record.startedBy.kind !== "card") continue;
		const card = await findStartCard(harness, record.startedBy.cardId);
		if (card === undefined) continue;
		await admitHostInput(harness, record.orchestratorId, startMessage(card, WEB_ANSWER_INTRO), `start:${card.cardId}`, ENGINEER_ENTRY);
	}
}
