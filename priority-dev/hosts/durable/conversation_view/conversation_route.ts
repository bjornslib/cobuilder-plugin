import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { readConversations } from "./conversation_entries.ts";
import { redactEntry } from "./lead_thread_entries.ts";
import { createOwnSessionReader } from "./own_session_entries.ts";

/** A function that removes what the engineer must not see from a text. The routes call it on every text that they return. */
export type Redact = (text: string) => string;

/** What the view needs of the gateway options. */
export type ConversationViewOptions = { host: OversightHost; storeFile: string; redact?: Redact };

const CONVERSATION_PREFIX = "/api/conversation/";

/** One reader for each host, so a poll reads only what is new. */
const readers = new WeakMap<OversightHost, ReturnType<typeof createOwnSessionReader>>();

/** The own session of the team lead `id`, redacted at each poll. A file that is not read gives its cause, and no entry. */
async function ownSession(host: OversightHost, id: string, after: number, redact: Redact): Promise<{ status: number; body: unknown }> {
	const ref = host.steering.transcriptRef(id);
	if (ref === undefined) return { status: 404, body: { error: "not found" } };
	const read = readers.get(host) ?? createOwnSessionReader(host.steering.ports, host.steering.session);
	readers.set(host, read);
	try {
		const { entries, note } = await read(id, ref.sessionFile);
		const shown = entries.filter((entry) => entry.n > after).map((entry) => ({ ...entry, ...(entry.tool === undefined ? {} : { tool: redact(entry.tool) }), text: redact(entry.text) }));
		return { status: 200, body: { entries: shown, ...(note === undefined ? {} : { note }) } };
	} catch (error) {
		return { status: 200, body: { entries: [], error: redact(error instanceof Error ? error.message : String(error)) } };
	}
}

/**
 * The two read-only routes of the conversation view: `GET /api/conversations` and `GET /api/conversation/<id>?after=<n>`.
 * With `src=own` the second one gives the own session of a team lead in place of its Durable conversation.
 * Gives the status and the JSON body, or null when the request is not one of the two routes. The caller checks the page token first.
 */
export async function conversationView(method: string | undefined, url: string, o: ConversationViewOptions): Promise<{ status: number; body: unknown } | null> {
	if (method !== "GET") return null;
	const { pathname, searchParams } = new URL(url, "http://page");
	const redact = o.redact ?? ((text: string) => text);
	if (pathname === "/api/conversations") {
		const { summaries } = await readConversations(o.host, o.storeFile);
		return { status: 200, body: summaries.map((summary) => ({ ...summary, title: redact(summary.title) })) };
	}
	if (!pathname.startsWith(CONVERSATION_PREFIX)) return null;
	let id: string;
	try {
		id = decodeURIComponent(pathname.slice(CONVERSATION_PREFIX.length));
	} catch {
		return { status: 400, body: { error: "bad path" } };
	}
	const asked = Number(searchParams.get("after") ?? 0);
	const after = Number.isFinite(asked) ? asked : 0;
	if (searchParams.get("src") === "own") return ownSession(o.host, id, after, redact);
	const entries = (await readConversations(o.host, o.storeFile)).entries.get(id);
	if (entries === undefined) return { status: 404, body: { error: "not found" } };
	return { status: 200, body: { entries: entries.filter((entry) => entry.n > after).map((entry) => redactEntry(entry, redact)) } };
}
