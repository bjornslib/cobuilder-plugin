// The watch of the orchestrator answers: each one that starts with `Escalate:` opens one question item.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type Conversation, defineDoc, type Harness } from "@earendil-works/pi-durable";
import { inputMessage, unescapeData } from "../engineer_channels/web_page_state.ts";
import { answersIn, entriesOf, newestOf, type OrchestratorAnswer } from "../telegram_delivery/engineer_message.ts";
import { ASK_REASON, type AskDeps, entrySource, isEscalation, openAsk } from "./open_ask.ts";

/** Every entry up to `cursor` is scanned. No entry up to `since`, the newest one at the first start of the watch, opens an item. */
const WatchCursor = defineDoc<{ cursor: number; since?: number; cursors?: Record<string, { cursor: number; since?: number }> }>({
	kind: "priority.escalation_watch",
	version: 1,
	scope: "session",
	initial: () => ({ cursor: 0 }),
	checkpointWhen: () => false,
});

const BOARD_AUTHOR = /^<board-data author="([^"]*)"/;

/** The team lead that an input is about: its stop, the post of its blocker, or an answer of the engineer about it. */
function leadOfInput(input: string, known: string[]): string | undefined {
	const author = BOARD_AUTHOR.exec(input);
	const childId = author === null ? inputMessage(input, 0).about : unescapeData(author[1]!);
	return childId !== undefined && known.includes(childId) ? childId : undefined;
}

/** The newest entry that the watch never scans, so an escalation up to it has no item. 0 with no watch yet. */
export async function watchedSince(harness: Harness): Promise<number> {
	return (await harness.snapshot(WatchCursor, BACKGROUND_CONTEXT))?.since ?? 0;
}

export type EscalationWatch = {
	/** Scan what is new. It resolves when a pass that began after this call ended. */
	scan(): Promise<void>;
};

/** `conversation` is that of the chief orchestrator; `conversations` lists every open orchestrator conversation to scan. */
export type EscalationWatchDeps = AskDeps & {
	conversation: Conversation;
	conversations?(): Promise<Conversation[]>;
	leadOwner?(childId: string): string | undefined;
};

function ask(answer: OrchestratorAnswer, d: EscalationWatchDeps, conv: Conversation) {
	const childId = leadOfInput(answer.input, d.state().teamLeads);
	const orchestratorId = childId === undefined ? String(conv.id) : (d.leadOwner?.(childId) ?? String(conv.id));
	const source = conv.id === d.conversation.id ? entrySource(answer.key) : `entry:${conv.id}:${answer.key}`;
	return openAsk({
		kind: "question",
		...(childId === undefined ? {} : { childId }),
		orchestratorId,
		source,
		text: answer.text,
		reason: ASK_REASON,
		inReply: true,
		...(answer.from === undefined ? {} : { from: answer.from }),
	}, d);
}

function saveWatchCursor(harness: Harness, rootKey: string, key: string, cursor: number, since?: number): Promise<void> {
	return harness.commit(async (tx) => {
		const doc = await tx.doc(WatchCursor);
		doc.cursors ??= {};
		doc.cursors[key] = { cursor, ...(since === undefined ? {} : { since }) };
		if (key === rootKey) {
			doc.cursor = cursor;
			if (since !== undefined) doc.since = since;
		}
	}, BACKGROUND_CONTEXT);
}

async function scanConversation(
	d: EscalationWatchDeps,
	conv: Conversation,
	cursors: Map<string, number>,
	seen: Map<string, number>,
	rootKey: string,
	rootSince: number,
): Promise<void> {
	const key = String(conv.id);
	const newest = await newestOf(conv);
	if (newest === seen.get(key)) return;
	const cursor = cursors.get(key) ?? 0;
	const { answers, resume } = answersIn(await entriesOf(conv, cursor + 1));
	for (const answer of answers) if (isEscalation(answer.text)) await ask(answer, d, conv);
	seen.set(key, newest);
	// The turn of the last input is read again, because a later answer of it needs its input.
	if (resume - 1 <= cursor) return;
	cursors.set(key, resume - 1);
	await saveWatchCursor(d.harness, rootKey, key, resume - 1, key === rootKey ? rootSince : undefined);
}

/**
 * Scan after each commit, from a saved cursor per orchestrator conversation. A store with no cursor starts at its newest root entry, so old answers open nothing.
 * An answer that an earlier host committed and did not scan opens its item in the first pass.
 */
export async function startEscalationWatch(d: EscalationWatchDeps): Promise<EscalationWatch> {
	const stored = await d.harness.snapshot(WatchCursor, BACKGROUND_CONTEXT);
	const rootKey = String(d.conversation.id);
	const rootCursor = stored?.cursors?.[rootKey]?.cursor ?? stored?.cursor ?? (await newestOf(d.conversation));
	const rootSince = stored?.cursors?.[rootKey]?.since ?? stored?.since ?? rootCursor;
	if (stored === undefined) await saveWatchCursor(d.harness, rootKey, rootKey, rootCursor, rootSince);
	const cursors = new Map<string, number>(Object.entries(stored?.cursors ?? {}).map(([k, v]) => [k, v.cursor]));
	if (!cursors.has(rootKey)) cursors.set(rootKey, rootCursor);
	const seen = new Map<string, number>();
	let open = true;
	let scheduled = false;
	let queue = Promise.resolve();

	async function pass(): Promise<void> {
		scheduled = false;
		if (!open) return;
		const convs = d.conversations ? await d.conversations() : [d.conversation];
		for (const conv of convs) {
			if (!open) return;
			await scanConversation(d, conv, cursors, seen, rootKey, rootSince);
		}
	}

	function scan(): Promise<void> {
		if (open && !scheduled) {
			scheduled = true;
			queue = queue.then(pass).catch((error: unknown) => console.error("The scan for escalations failed:", error));
		}
		return queue;
	}

	d.harness.subscribeClose(() => void (open = false));
	d.harness.observeCommits({ advance: () => void scan(), end: () => void (open = false) });
	await scan();
	return { scan };
}
