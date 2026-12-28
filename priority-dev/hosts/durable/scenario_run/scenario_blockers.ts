// Which team lead raised each blocker thread of a run, from the store that its host still holds open. The store is read, never written.

import { liveValues } from "../waiting_work_report/waiting_work_report.ts";
import { BLOCKER_THREADS_KIND } from "../team_lead_board/blocker_threads.ts";

/** The team lead id by blocker thread id. */
export async function blockerRaisersOf(storeFile: string): Promise<Record<string, string>> {
	const documents = (liveValues(storeFile, [BLOCKER_THREADS_KIND]).get(BLOCKER_THREADS_KIND) ?? []) as { raisers: Record<string, string> }[];
	return Object.assign({}, ...documents.map((document) => document.raisers));
}
