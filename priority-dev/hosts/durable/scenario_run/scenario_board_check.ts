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

function hasPeerReply(thread: Thread, marker: string): boolean {
	const root = thread.root_post?.author;
	if (!isTeamLead(root)) return false;
	return (thread.results ?? []).some((post) => post.author !== root && isTeamLead(post.author) && String(post.text_preview).includes(marker));
}

export function peerReply(marker: string, view: RunView): { ok: boolean; detail: string } {
	const entries = view.conversations.flatMap((conversation) => conversation.entries);
	const found = entries.some((entry) => {
		if (entry.kind !== "tool-result" || entry.tool !== "board") return false;
		const thread = threadOf(entry.text);
		return thread !== undefined && hasPeerReply(thread, marker);
	});
	if (found) return { ok: true, detail: `a team lead replied to another with ${JSON.stringify(marker)}` };
	return { ok: false, detail: `no board thread of a team lead holds a reply of another team lead with ${JSON.stringify(marker)}` };
}
