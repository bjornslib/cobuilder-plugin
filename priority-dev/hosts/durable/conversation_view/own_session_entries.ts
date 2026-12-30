// The own session of a team lead as entries (openrig slice 25). The host keeps the newest entries of each file and reads only what is new. The
// team lead writes the file, so it is read by the safe read, and only the coding harness adapter parses it.
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionEntry, SessionReader } from "../coding_harness/coding_harness.ts";
import { readSessionFrom, type SessionMark } from "../stop_delivery/session_read.ts";

/** The most entries of one session that the page gets. */
const NEWEST = 500;

export type OwnSession = { entries: SessionEntry[]; note?: string };

type Held = SessionMark & { file: string; entries: SessionEntry[] };

/** The entries of the session file of a team lead, the newest `NEWEST` at most, with `n` from the start of the session. Rejects when the file is not read. */
export function createOwnSessionReader(ports: ProcessPort, session: SessionReader): (childId: string, file: string) => Promise<OwnSession> {
	const held = new Map<string, Held>();
	/** The read that runs now for one team lead and file. A second poll waits for it, so the file does not leave its machine twice. */
	const pending = new Map<string, Promise<OwnSession>>();
	const read = async (childId: string, file: string): Promise<OwnSession> => {
		const before = held.get(childId)?.file === file ? held.get(childId) : undefined;
		const { fresh, text, end, sum } = await readSessionFrom(ports, file, before);
		const kept = fresh || before === undefined ? [] : before.entries;
		const last = kept.at(-1)?.n ?? 0;
		const added = session.entries(text, 0).entries.map((entry) => ({ ...entry, n: last + entry.n }));
		const entries = added.length === 0 ? kept : [...kept, ...added].slice(-NEWEST);
		held.set(childId, { file, end, sum, entries });
		return { entries, ...((entries[0]?.n ?? 1) > 1 ? { note: `Only the newest ${NEWEST} entries show.` } : {}) };
	};
	return (childId, file) => {
		const key = JSON.stringify([childId, file]);
		const running = pending.get(key) ?? read(childId, file).finally(() => pending.delete(key));
		pending.set(key, running);
		return running;
	};
}
