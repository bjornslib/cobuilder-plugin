// The check `peerReply`, over the `board` results of a run: one team lead started a thread, and another team lead replied in it with the marker.

import type { RunView } from "./scenario_checks.ts";

/** A team lead is any post author other than the orchestrator. */
const isTeamLead = (author: unknown): boolean => typeof author === "string" && author !== "/root";

type Post = { author?: unknown; text_preview?: unknown };
type Thread = { root_post?: Post; results?: Post[] };

/** The thread of one `read_thread` result, or undefined for an error text or any other board result. */
function threadOf(text: string): Thread | undefined {
	try {
		const value = JSON.parse(text) as Thread | null;
		return value?.root_post === undefined ? undefined : value;
	} catch {
		return undefined;
	}
}

/** The reply of another team lead with the marker, to a thread that a team lead started. */
function peerPost(thread: Thread, marker: string): Post | undefined {
	const root = thread.root_post?.author;
	if (!isTeamLead(root)) return undefined;
	return (thread.results ?? []).find((post) => post.author !== root && isTeamLead(post.author) && String(post.text_preview).includes(marker));
}

const quoted = (post: Post) => `${post.author} ${JSON.stringify(post.text_preview)}`;

/** The detail of a pass names both posts and their authors, so a report shows the thread. */
export function peerReply(marker: string, view: RunView): { ok: boolean; detail: string } {
	for (const entry of view.conversations.flatMap((conversation) => conversation.entries)) {
		if (entry.kind !== "tool-result" || entry.tool !== "board") continue;
		const thread = threadOf(entry.text);
		const reply = thread === undefined ? undefined : peerPost(thread, marker);
		if (thread?.root_post !== undefined && reply !== undefined) return { ok: true, detail: `post by ${quoted(thread.root_post)}, reply by ${quoted(reply)}` };
	}
	return { ok: false, detail: `no board thread of a team lead holds a reply of another team lead with ${JSON.stringify(marker)}` };
}
