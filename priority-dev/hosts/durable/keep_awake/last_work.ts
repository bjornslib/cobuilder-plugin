// The time of the last work, kept in the store, so that a host restart neither loses it nor counts as work.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, type Cursor, defineDoc, type EntryId, type Storage } from "@earendil-works/pi-durable";
import { isSentByEngineer } from "../engineer_channels/engineer_input.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";

const PAGE = 100;

/** `engineerMark` is the newest entry of the orchestrator that a check read, and `waits` names the waits on the engineer that it saw. */
type Kept = { lastWorkAt: number; engineerMark?: EntryId; waits: string[] };

const KeptWork = defineDoc<Kept>({
	kind: "priority.keep_awake",
	version: 1,
	scope: "session",
	initial: () => ({ lastWorkAt: 0, waits: [] }),
	// It can change each minute, so a restart must not replay one change for each minute of work.
	checkpointWhen: (_value, _ops, { deltasSinceBase }) => deltasSinceBase >= PAGE,
});

/** What one check at `at` saw: work under way, the newest stop of a turn, and the names of the open waits. */
export type Seen = { at: number; working: boolean; stoppedAt: number; waits: string[] };

/** Whether an entry after `mark` is a message of the engineer, also one whose run has ended, and the mark for the next read. */
async function engineerMessagesAfter(storage: Storage, conversationId: ConversationId, mark: EntryId | undefined) {
	const query = { conversationId, ...(mark === undefined ? {} : { minEntryId: mark }) };
	let newest = mark;
	let cursor: Cursor | undefined;
	let found = false;
	do {
		// Newest first, so the first entry of the first page is the next mark.
		const page = await storage.scanEntries(query, PAGE, cursor, BACKGROUND_CONTEXT);
		if (cursor === undefined) newest = page.items[0]?.id ?? mark;
		found = page.items.some((entry) => entry.id !== mark && isSentByEngineer(entry));
		cursor = page.next;
	} while (!found && cursor !== undefined);
	return { found, mark: newest };
}

/**
 * Add what a check saw to the record of the store, and give the time of the last work: 0 when the store holds none.
 * A message of the engineer and a wait that ended since the check before are work too. A check that saw no work moves no time.
 */
export async function recordWork({ harness, storage, orchestratorId }: OversightHost, seen: Seen): Promise<number> {
	const before = await harness.snapshot(KeptWork, BACKGROUND_CONTEXT);
	const engineer = await engineerMessagesAfter(storage, Number(orchestratorId) as ConversationId, before?.engineerMark);
	return harness.commit(async (tx) => {
		const kept = await tx.doc(KeptWork);
		const waitEnded = kept.waits.some((wait) => !seen.waits.includes(wait));
		const working = seen.working || engineer.found || waitEnded;
		const lastWorkAt = Math.max(kept.lastWorkAt, seen.stoppedAt, working ? seen.at : 0);
		if (lastWorkAt !== kept.lastWorkAt) kept.lastWorkAt = lastWorkAt;
		if (engineer.mark !== kept.engineerMark) kept.engineerMark = engineer.mark;
		if (kept.waits.join() !== seen.waits.join()) kept.waits = seen.waits;
		return lastWorkAt;
	}, BACKGROUND_CONTEXT);
}
