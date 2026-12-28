// The report of the interrupted calls: one input to the orchestrator for each lead, and the notices on the lead's next bridge result.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import type { BridgeResult, KillHook, PendingNotice, PendingOutcome } from "../board_family_contract.ts";
import { quoteJson } from "../board_calls.ts";
import { messageText } from "../bridge_model.ts";
import type { SeatCallStore } from "./seat_call_store.ts";

const INPUT_START = "<board-pending ";

type Orchestrator = { harness: Harness; orchestratorId: ConversationId };

/** The notice without the delivery marks of the store. */
function noticeOf({ lead_reported, orchestrator_notified, ...notice }: PendingOutcome): PendingNotice {
	return notice;
}

async function conversationOf({ harness, orchestratorId }: Orchestrator) {
	const conversation = await harness.conversation(orchestratorId, BACKGROUND_CONTEXT);
	if (conversation === undefined) throw new Error("the orchestrator conversation does not exist");
	return conversation;
}

/**
 * One `board-pending` input for each lead with an outcome the orchestrator does not have yet. The mark comes after the send.
 * The request id names the list, so Durable admits a list that an earlier host already sent only once.
 */
export async function notifyOrchestrator(o: Orchestrator & { store: SeatCallStore; at: KillHook | undefined }): Promise<void> {
	const unsentByLead = (await o.store.outcomesByLead())
		.map(([leadId, outcomes]) => [leadId, outcomes.filter((outcome) => !outcome.orchestrator_notified)] as const)
		.filter(([, unsent]) => unsent.length > 0);
	// No call is named here: the hook gets an empty request id.
	if (unsentByLead.length > 0) await o.at?.("after-restart-write", "");
	for (const [leadId, unsent] of unsentByLead) {
		const label = `team-lead-${leadId}`;
		const ids = unsent.map((outcome) => outcome.request_id).sort();
		const requestId = `pending:${label}:${ids.join(",")}`;
		const content = `${INPUT_START}lead="${label}">\n${quoteJson(unsent.map(noticeOf))}\n</board-pending>`;
		const conversation = await conversationOf(o);
		await conversation.submit({ type: "input", content, requestId, whenBusy: "followUp" }, BACKGROUND_CONTEXT);
		await o.at?.("after-orchestrator-send", requestId);
		await o.store.markOutcomes(leadId, ids, "orchestrator_notified");
	}
}

/** Every `board-pending` input text of the orchestrator conversation, after its queued inputs ran. */
export async function orchestratorInputs(orchestrator: Orchestrator): Promise<string[]> {
	const conversation = await conversationOf(orchestrator);
	await conversation.waitForIdle(BACKGROUND_CONTEXT);
	const { contributions } = await conversation.context(BACKGROUND_CONTEXT);
	return contributions
		.flat()
		.filter((message) => message.role === "user")
		.map(messageText)
		.filter((text) => text.startsWith(INPUT_START));
}

/** The result with the outcomes that the lead did not get yet beside it. */
export async function withPendingOutcomes(store: SeatCallStore, leadId: string, result: BridgeResult): Promise<BridgeResult> {
	const notices = (await store.pendingOutcomes(leadId)).filter((outcome) => !outcome.lead_reported).map(noticeOf);
	return notices.length === 0 ? result : { ...result, pending_outcomes: notices };
}
