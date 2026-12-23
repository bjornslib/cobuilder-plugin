import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId } from "@earendil-works/pi-durable";
import { readSavedThreads, type SavedThread } from "@howaboua/pi-durable-board";
import type { Redact } from "../conversation_view/conversation_route.ts";
import { leadAddresses } from "../team_lead_board/seat.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";

/** Who wrote a post. `task` is the first line of the task of a team lead. */
export type Author = { address: string; kind: "orchestrator" | "team-lead"; name: string; task?: string };

/** What the view needs of the gateway options. */
export type BoardViewOptions = { host: OversightHost; redact?: Redact };

const LIST_PATH = "/api/board";
const THREAD_PREFIX = "/api/board/thread/";
const ORCHESTRATOR_ADDRESS = "/root";
const LINE_LENGTH = 80;

/** The first line of a redacted text. The redaction comes first, so a cut never keeps a part of a secret. */
const firstLine = (redact: Redact, text: string) => redact(text).split("\n", 1)[0]!.slice(0, LINE_LENGTH);

/** The author of each board address of this host. An address that posts again gets the same object. */
async function authorsOf(host: OversightHost, redact: Redact): Promise<(address: string) => Author> {
	const childIds = await leadAddresses(host.harness);
	const tasks = new Map(host.teamLeads().map((lead) => [lead.childId, lead.task]));
	const authors = new Map<string, Author>([[ORCHESTRATOR_ADDRESS, { address: ORCHESTRATOR_ADDRESS, kind: "orchestrator", name: "orchestrator" }]]);
	return (address) => {
		let author = authors.get(address);
		if (author === undefined) {
			const childId = childIds.get(address);
			const task = childId === undefined ? undefined : tasks.get(childId);
			const known = childId === undefined ? undefined : host.leadName(childId);
			const name = known === undefined ? address : redact(known);
			author = { address, kind: "team-lead", name, ...(task === undefined ? {} : { task: firstLine(redact, task) }) };
			authors.set(address, author);
		}
		return author;
	};
}

/** One row of the board list. `posts` of a saved thread are oldest first. */
function rowOf(thread: SavedThread, authorOf: (address: string) => Author, redact: Redact) {
	const first = thread.posts[0]!;
	const last = thread.posts.at(-1)!;
	return {
		id: thread.threadId,
		channel: redact(thread.channel),
		title: firstLine(redact, first.text),
		author: authorOf(first.author),
		replies: thread.posts.length - 1,
		participants: [...new Set(thread.posts.map((post) => authorOf(post.author)))],
		createdAt: Date.parse(first.createdAt),
		lastAt: Date.parse(last.createdAt),
		last: { author: authorOf(last.author), line: firstLine(redact, last.text) },
	};
}

/**
 * The two read-only routes of the board view: `GET /api/board` and `GET /api/board/thread/<id>`.
 * Gives the status and the JSON body, or null when the request is not one of the two routes. The caller checks the page token first.
 * It reads the saved threads, so it moves no read mark and wakes nobody.
 */
export async function boardView(method: string | undefined, url: string, o: BoardViewOptions): Promise<{ status: number; body: unknown } | null> {
	if (method !== "GET") return null;
	const { pathname } = new URL(url, "http://page");
	if (pathname !== LIST_PATH && !pathname.startsWith(THREAD_PREFIX)) return null;
	let id: string | undefined;
	try {
		if (pathname !== LIST_PATH) id = decodeURIComponent(pathname.slice(THREAD_PREFIX.length));
	} catch {
		return { status: 400, body: { error: "bad path" } };
	}
	const redact = o.redact ?? ((text: string) => text);
	const threads = await readSavedThreads(o.host.storage, Number(o.host.orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	const authorOf = await authorsOf(o.host, redact);
	if (id === undefined) {
		const rows = threads.filter((thread) => thread.posts.length > 0).map((thread) => rowOf(thread, authorOf, redact));
		return { status: 200, body: { threads: rows.sort((a, b) => b.lastAt - a.lastAt) } };
	}
	const thread = threads.find((candidate) => candidate.threadId === id);
	if (thread === undefined) return { status: 404, body: { error: "not found" } };
	const posts = thread.posts.map((post) => ({ id: post.messageId, author: authorOf(post.author), createdAt: Date.parse(post.createdAt), text: redact(post.text) }));
	return { status: 200, body: { id: thread.threadId, channel: redact(thread.channel), posts } };
}
