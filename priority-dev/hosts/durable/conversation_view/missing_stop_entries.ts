// What the board does not hold of a lead thread, among its entries: a stop that has no post, and a post that is behind.
import type { MissingStop } from "../lead_threads/missing_stop.ts";
import type { OwedPost } from "../lead_threads/owed_post.ts";
import type { ReadState } from "../waiting_lead/waiting_state.ts";
import type { ThreadEntry } from "./lead_thread_entries.ts";

/** `missing` is keyed by the leaf of the stop, and `owed` by the request id of the post. */
export type Unposted = { missing: Readonly<Record<string, MissingStop>>; owed: Readonly<Record<string, OwedPost>> };

/** `stops` and `steers` name those that have a post. */
type Lead = { name: string | undefined; stops: Set<string>; steers: Set<string>; readStates: Readonly<Record<string, ReadState>> };

function stopEntry(lead: Lead, text: string, time: number, reading: ReadState | undefined): ThreadEntry {
	return { kind: "stop", author: "team lead", ...(lead.name === undefined ? {} : { name: lead.name }), ...(reading === undefined ? {} : { reading: { ...reading } }), text, time };
}

function behindEntry(lead: Lead, { mark, text, time, behind }: OwedPost): ThreadEntry[] {
	// A post that is not late yet is on its way.
	if (behind === undefined) return [];
	if ("steer" in mark) return lead.steers.has(mark.steer) ? [] : [{ kind: "message", author: "own orchestrator", steerId: mark.steer, text, time, behind }];
	return lead.stops.has(mark.stop) ? [] : [{ ...stopEntry(lead, text, time, lead.readStates[mark.stop]), behind }];
}

/** `posted` with each stop of `missing` and each late post of `owed` that has no post, in the order of time. */
export function withUnposted(posted: ThreadEntry[], { missing, owed }: Unposted, lead: Lead): ThreadEntry[] {
	const stops = Object.entries(missing)
		.filter(([leafId]) => !lead.stops.has(leafId))
		.map(([leafId, { text, time, cause }]) => stopEntry(lead, text, time, cause === undefined ? lead.readStates[leafId] : { state: "not read", cause }));
	const added = [...stops, ...Object.values(owed).flatMap((post) => behindEntry(lead, post))];
	return added.length === 0 ? posted : [...posted, ...added].sort((a, b) => a.time - b.time);
}
