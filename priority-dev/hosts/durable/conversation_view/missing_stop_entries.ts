// The stops that the board does not hold, among the entries of a lead thread.
import type { MissingStop } from "../lead_threads/missing_stop.ts";
import type { LeadThreadRecord } from "../lead_threads/lead_thread_record.ts";
import type { ReadState } from "../waiting_lead/waiting_state.ts";
import type { ThreadEntry } from "./lead_thread_entries.ts";

type Lead = { name: string | undefined; marks: LeadThreadRecord["marks"]; readStates: Readonly<Record<string, ReadState>> };

/** `posted` with each stop of `missing` that has no post, in the order of time. */
export function withMissingStops(posted: ThreadEntry[], missing: Readonly<Record<string, MissingStop>>, { name, marks, readStates }: Lead): ThreadEntry[] {
	const inThread = new Set(Object.values(marks).map((mark) => ("stop" in mark ? mark.stop : undefined)));
	const added = Object.entries(missing)
		.filter(([leafId]) => !inThread.has(leafId))
		.map(([leafId, { text, time, cause }]): ThreadEntry => {
			const reading: ReadState | undefined = cause === undefined ? readStates[leafId] : { state: "not read", cause };
			return { kind: "stop", author: "team lead", ...(name === undefined ? {} : { name }), ...(reading === undefined ? {} : { reading: { ...reading } }), text, time };
		});
	return added.length === 0 ? posted : [...posted, ...added].sort((a, b) => a.time - b.time);
}
