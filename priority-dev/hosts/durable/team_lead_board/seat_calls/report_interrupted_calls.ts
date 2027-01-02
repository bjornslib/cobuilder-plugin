// The report of the calls that a restart interrupted, from the store to the orchestrator.
import type { Harness } from "@earendil-works/pi-durable";
import { admitHostInput } from "../../conversation_host/host_input.ts";
import { redactStrings } from "../../secret_sharing/secret_redaction.ts";
import { escapeAttribute } from "../../stop_delivery/team_lead_data_quote.ts";
import { quoteJson } from "../team_lead_board.ts";
import { seatCallStore } from "./seat_call_store.ts";

/**
 * Send one `board-pending` input for each team lead with an outcome that the orchestrator does not have, then mark those outcomes.
 * A crash between the two repeats the input under the same request id, so the orchestrator sees it once.
 */
export async function reportInterruptedCalls(harness: Harness, orchestratorId: string, redact: (text: string) => string, leadOwner?: (childId: string) => string | undefined): Promise<void> {
	const store = seatCallStore(harness);
	for (const [childId, notices] of await store.unnotifiedNotices()) {
		const requestIds = notices.map((notice) => notice.request_id).sort();
		const input = `<board-pending lead="${escapeAttribute(childId)}">\n${quoteJson(redactStrings(redact, notices))}\n</board-pending>`;
		await admitHostInput(harness, leadOwner?.(childId) ?? orchestratorId, input, `pending:${childId}:${requestIds.join(",")}`);
		await store.markNotified(childId, requestIds);
	}
}
