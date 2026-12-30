// What a team lead from before the lead threads had in its conversation: the inputs about it, and each steer call to it with the result.
// The host saves, once and before it schedules anything, the newest entry of the orchestrator for each lead that has no lead thread then.
// Only the entries up to that one count, so what a later steer or stop adds shows in the thread alone.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, defineDoc, type Harness } from "@earendil-works/pi-durable";
import { inputMessage } from "../engineer_channels/web_page_state.ts";
import { leadThreadRecords } from "../lead_threads/lead_thread_record.ts";

/** `cuts`: by childId, the id of the newest entry of the orchestrator when the host first knew the lead with no thread. */
const EarlierLeads = defineDoc<{ cuts: Record<string, number> }>({
	kind: "priority.earlier_leads",
	version: 1,
	scope: "session",
	initial: () => ({ cuts: {} }),
	checkpointWhen: () => false,
});

/** By childId, the newest entry that belongs to the earlier entries of the lead. */
export async function earlierCuts(harness: Harness): Promise<Readonly<Record<string, number>>> {
	return (await harness.snapshot(EarlierLeads, BACKGROUND_CONTEXT))?.cuts ?? {};
}

/**
 * Save the cut of each stored lead that has no thread and no cut. A new lead whose host ended before its thread record gets one too:
 * no entry up to it is about that lead.
 */
export async function keepEarlierCuts(harness: Harness, orchestratorId: ConversationId, childIds: string[]): Promise<void> {
	const [threads, cuts] = [await leadThreadRecords(harness), await earlierCuts(harness)];
	const unmarked = childIds.filter((childId) => threads[childId] === undefined && cuts[childId] === undefined);
	if (unmarked.length === 0) return;
	const conversation = await harness.conversation(orchestratorId, BACKGROUND_CONTEXT);
	const entries = (await conversation?.context(BACKGROUND_CONTEXT))?.entries ?? [];
	// The newest id, not the last one: the marker of a compaction stands first and is newer than the entries that it keeps.
	const newest = entries.reduce((most, entry) => Math.max(most, entry.id), 0);
	await harness.commit(async (tx) => {
		const draft = await tx.doc(EarlierLeads);
		for (const childId of unmarked) draft.cuts[childId] = newest;
	}, BACKGROUND_CONTEXT);
}

/** `callId` is that of the tool call that the entry is or answers. */
type Attributable = { kind: string; tool?: string; text: string; callId?: string };

function leadOfInput(text: string): string | undefined {
	const input = inputMessage(text, 0);
	return input.kind === "team-lead" || input.kind === "reading" ? input.about : undefined;
}

/** The entries that are about one lead. A steer can name it by its id or by its name. */
export function entriesAbout<Entry extends Attributable>(entries: Entry[], childId: string, name: string | undefined): Entry[] {
	const calls = new Set<string>();
	return entries.filter((entry) => {
		if (entry.kind === "input") return leadOfInput(entry.text) === childId;
		if (entry.kind === "tool-result") return entry.callId !== undefined && calls.has(entry.callId);
		if (entry.kind !== "tool-call" || entry.tool !== "steer_team_lead") return false;
		const named = (JSON.parse(entry.text) as { childId?: unknown }).childId;
		if (named !== childId && (name === undefined || named !== name)) return false;
		if (entry.callId !== undefined) calls.add(entry.callId);
		return true;
	});
}
