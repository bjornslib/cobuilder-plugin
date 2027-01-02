// The watch of the orchestrator answers: each one that starts with `Escalate:` opens one question item.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type Conversation, defineDoc, type Harness } from "@earendil-works/pi-durable";
import { inputMessage, unescapeData } from "../engineer_channels/web_page_state.ts";
import { answersIn, entriesOf, newestOf, type OrchestratorAnswer } from "../telegram_delivery/engineer_message.ts";
import { ASK_REASON, type AskDeps, entrySource, isEscalation, openAsk } from "./open_ask.ts";

/** Every entry up to `cursor` is scanned. No entry up to `since`, the newest one at the first start of the watch, opens an item. */
const WatchCursor = defineDoc<{ cursor: number; since?: number }>({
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

/** `conversation` is that of the orchestrator. */
export type EscalationWatchDeps = AskDeps & { conversation: Conversation; leadOwner?(childId: string): string | undefined };

function ask(answer: OrchestratorAnswer, d: EscalationWatchDeps) {
	const childId = leadOfInput(answer.input, d.state().teamLeads);
	const orchestratorId = childId === undefined ? String(d.conversation.id) : (d.leadOwner?.(childId) ?? String(d.conversation.id));
	return openAsk({
		kind: "question",
		...(childId === undefined ? {} : { childId }),
		orchestratorId,
		source: entrySource(answer.key),
		text: answer.text,
		reason: ASK_REASON,
		inReply: true,
		...(answer.from === undefined ? {} : { from: answer.from }),
	}, d);
}

/**
 * Scan after each commit, from a saved cursor. A store with no cursor starts at its newest entry, so old answers open nothing.
 * An answer that an earlier host committed and did not scan opens its item in the first pass.
 */
export async function startEscalationWatch(d: EscalationWatchDeps): Promise<EscalationWatch> {
	const stored = await d.harness.snapshot(WatchCursor, BACKGROUND_CONTEXT);
	const save = (next: { cursor: number; since?: number }) => d.harness.commit(async (tx) => void Object.assign(await tx.doc(WatchCursor), next), BACKGROUND_CONTEXT);
	let cursor = stored?.cursor ?? (await newestOf(d.conversation));
	if (stored === undefined) await save({ cursor, since: cursor });
	let seen = -1;
	let open = true;
	let scheduled = false;
	let queue = Promise.resolve();

	async function pass(): Promise<void> {
		scheduled = false;
		if (!open) return;
		const newest = await newestOf(d.conversation);
		if (newest === seen) return;
		const { answers, resume } = answersIn(await entriesOf(d.conversation, cursor + 1));
		for (const answer of answers) if (isEscalation(answer.text)) await ask(answer, d);
		seen = newest;
		// The turn of the last input is read again, because a later answer of it needs its input.
		if (resume - 1 <= cursor) return;
		cursor = resume - 1;
		await save({ cursor });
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
