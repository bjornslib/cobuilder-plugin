import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { readConversations } from "./conversation_entries.ts";
import { redactEntry } from "./lead_thread_entries.ts";

/** A function that removes what the engineer must not see from a text. The routes call it on every text that they return. */
export type Redact = (text: string) => string;

/** What the view needs of the gateway options. */
export type ConversationViewOptions = { host: OversightHost; storeFile: string; redact?: Redact };

const CONVERSATION_PREFIX = "/api/conversation/";

/**
 * The two read-only routes of the conversation view: `GET /api/conversations` and `GET /api/conversation/<id>?after=<n>`.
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
	const entries = (await readConversations(o.host, o.storeFile)).entries.get(id);
	if (entries === undefined) return { status: 404, body: { error: "not found" } };
	const after = Number(searchParams.get("after") ?? 0);
	return { status: 200, body: { entries: entries.filter((entry) => entry.n > (Number.isFinite(after) ? after : 0)).map((entry) => redactEntry(entry, redact)) } };
}
