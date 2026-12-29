// The lead thread of each team lead (ADR-0065) as entries of its conversation: each message of the orchestrator, each report of a lead,
// and each stop with how its own reading stands. The store is read, never written.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId } from "@earendil-works/pi-durable";
import { readSavedThreads, type SavedPost } from "@howaboua/pi-durable-board";
import { ORCHESTRATOR_ADDRESS } from "../board_wake/wake_outbox.ts";
import { type LeadThreadRecord, leadThreadRecords } from "../lead_threads/lead_thread_record.ts";
import type { AuthorRole } from "../lead_threads/lead_threads.ts";
import { missingStops } from "../lead_threads/missing_stop.ts";
import { leadAddresses } from "../team_lead_board/seat.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { type ReadState, stopReadStatesOf } from "../waiting_lead/waiting_state.ts";
import { withMissingStops } from "./missing_stop_entries.ts";

/**
 * What an entry of a lead thread holds besides its text. `name` is that of the team lead that wrote it, `reading` is that of its stop, and
 * `state` says of a message that its steer has not reached the lead.
 */
export type ThreadFields = { author?: AuthorRole; name?: string; reading?: ReadState; state?: "not sent" };

/** `steerId`: that of the steer that a message is. */
export type ThreadEntry = ThreadFields & { kind: "message" | "report" | "stop"; text: string; time: number; steerId?: string };

/** How to name the author of a post, and how the reading of each stop of the lead stands. */
type Known = { nameOf(address: string): string | undefined; readStates: Readonly<Record<string, ReadState>> };

function entryOf(post: SavedPost, mark: LeadThreadRecord["marks"][string] | undefined, known: Known): ThreadEntry {
	const stop = mark !== undefined && "stop" in mark ? mark.stop : undefined;
	const base = { text: post.text, time: Date.parse(post.createdAt) };
	if (post.author === ORCHESTRATOR_ADDRESS) {
		const steerId = mark !== undefined && "steer" in mark ? mark.steer : undefined;
		return { ...base, kind: "message", author: "own orchestrator", ...(steerId === undefined ? {} : { steerId }) };
	}
	const name = known.nameOf(post.author);
	const lead = { ...base, author: "team lead" as const, ...(name === undefined ? {} : { name }) };
	if (stop === undefined) return { ...lead, kind: "report" };
	const reading = known.readStates[stop];
	return { ...lead, kind: "stop", ...(reading === undefined ? {} : { reading: { ...reading } }) };
}

/** The entries of the posts of one thread. The parts of a long text are one entry. */
function entriesOfPosts(posts: SavedPost[], marks: LeadThreadRecord["marks"], known: Known): ThreadEntry[] {
	const entries: ThreadEntry[] = [];
	for (const post of posts) {
		const mark = marks[post.messageId];
		const before = entries.at(-1);
		if (mark !== undefined && "more" in mark && before !== undefined) before.text += post.text;
		else entries.push(entryOf(post, mark, known));
	}
	return entries;
}

/** The thread entries of each team lead that has a lead thread, by childId, in the order of the thread. The opening post is not one. */
export async function leadThreadEntries(host: OversightHost): Promise<Map<string, ThreadEntry[]>> {
	// The threads first: a post and its mark are one commit, and the reading of a stop begins before its post.
	const threads = await readSavedThreads(host.storage, Number(host.orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	const records = await leadThreadRecords(host.harness);
	const readStates = await stopReadStatesOf(host.harness);
	const addresses = await leadAddresses(host.harness);
	// A model chooses the name of a lead, so it can hold a vault value.
	const nameOf = (address: string) => {
		const name = host.leadName(addresses.get(address) ?? "");
		return name === undefined ? undefined : host.redact(name);
	};
	const postsOf = new Map(threads.map((thread) => [thread.threadId, thread.posts]));
	const missing = await missingStops(host.harness);
	const entriesOf = (childId: string) => {
		const { threadId, marks } = records[childId] ?? { threadId: "", marks: {} };
		const stops = readStates[childId] ?? {};
		const posted = entriesOfPosts((postsOf.get(threadId) ?? []).slice(1), marks, { nameOf, readStates: stops });
		const name = host.leadName(childId);
		return withMissingStops(posted, missing[childId] ?? {}, { name: name === undefined ? undefined : host.redact(name), marks, readStates: stops });
	};
	return new Map([...new Set([...Object.keys(records), ...Object.keys(missing)])].map((childId) => [childId, entriesOf(childId)]));
}

/** `entry` with `redact` over its text, and over the cause of its reading. */
export function redactEntry<Entry extends ThreadFields & { text: string }>(entry: Entry, redact: (text: string) => string): Entry {
	const { reading } = entry;
	return {
		...entry,
		text: redact(entry.text),
		...(reading?.state === "not read" ? { reading: { ...reading, cause: redact(reading.cause) } } : {}),
	};
}
