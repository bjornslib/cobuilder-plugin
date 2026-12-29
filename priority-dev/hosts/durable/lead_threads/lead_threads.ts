// The lead thread of each team lead (ADR-0065): one lasting board thread, in which the host posts each steer and each stop.
// The host picks the conversation that posts, so the host alone sets the role of an author.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import type { createBoard } from "@howaboua/pi-durable-board";
import { ORCHESTRATOR_ADDRESS } from "../board_wake/wake_outbox.ts";
import { runSeatCall } from "../team_lead_board/seat.ts";
import { keepThread, markPost, type PostMark } from "./lead_thread_record.ts";

/** The board channel of the lead threads. */
export const LEAD_CHANNEL = "leads";

/** Who wrote a post of a lead thread. */
export type AuthorRole = "own orchestrator" | "team lead";

/** Board refuses a post of more bytes, so a longer text goes into several posts, each of this many code points at most. */
const BOARD_POST_BYTES = 65_536;
const PART_CODE_POINTS = BOARD_POST_BYTES / 4;

export type LeadThreadDeps = {
	board: Pick<ReturnType<typeof createBoard>, "ensureThread" | "post">;
	name(childId: string): string | undefined;
	redact(text: string): string;
};

/** What the host has only when its store is open. */
export type LeadThreadHost = {
	harness: Harness;
	orchestratorId: ConversationId;
	/** The board seats of the team leads. A seat posts what its lead says. */
	seats: { open(childId: string): Promise<ConversationId> };
};

/** How long a post that does not end holds the later posts of its thread, and the steer that waits for it. */
const HOLD_MS = 30_000;

/** What `work` answers, or undefined when it has not ended after `HOLD_MS`. The work goes on. */
function atMost<T>(work: Promise<T>): Promise<T | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<undefined>((resolve) => (timer = setTimeout(resolve, HOLD_MS)));
	return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const partsOf = (text: string): string[] => (Buffer.byteLength(text) <= BOARD_POST_BYTES ? [text] : text.match(new RegExp(`[\\s\\S]{1,${PART_CODE_POINTS}}`, "gu")) ?? [text]);

/**
 * Make the thread, and take the orchestrator out of its subscribers: it gets each stop as its input, so no post must reach it as a
 * notice too. A post that names it still does.
 */
async function makeThread(d: LeadThreadDeps, host: LeadThreadHost, childId: string) {
	const name = d.name(childId);
	if (name === undefined) throw new Error(`Unknown team lead ${childId}`);
	const seat = await host.seats.open(childId);
	const thread = { conversationId: host.orchestratorId, key: `lead:${childId}`, channel: LEAD_CHANNEL, text: `Lead thread of ${d.redact(name)}.` };
	const { threadId } = await host.harness.commit(async (tx) => {
		const made = await d.board.ensureThread(tx, thread);
		await keepThread(tx, childId, made.threadId);
		return made;
	}, BACKGROUND_CONTEXT);
	const unsubscribed = await runSeatCall(host.harness, seat, `lead-thread:${childId}`, { action: "unsubscribe", thread_id: threadId, target_agent: ORCHESTRATOR_ADDRESS });
	if (!unsubscribed.ok) throw new Error(`The lead thread of team lead ${childId} is not set up: ${unsubscribed.reason}`);
	return { threadId, seat };
}

/** One post of a lead thread. A repeat of one `key` posts nothing again. `leafId` is that of the stop that the post is. */
type Post = { author: AuthorRole; text: string; key: string; leafId?: string };

/** What the view must know of part `at` of a post, when the board does not hold it. */
const markOf = (at: number, leafId: string | undefined): PostMark | undefined => (at > 0 ? { more: true } : leafId === undefined ? undefined : { stop: leafId });

/** The lead threads of a host. `bind` comes before the first use. */
export function leadThreads(d: LeadThreadDeps) {
	let host: LeadThreadHost | undefined;
	const made = new Map<string, ReturnType<typeof makeThread>>();
	const bound = () => {
		if (host === undefined) throw new Error("The lead threads have no host yet");
		return host;
	};
	/** The lead thread of a team lead of the host. The first call makes it, and a failed one is tried again. */
	const open = (childId: string) => {
		let thread = made.get(childId);
		if (thread === undefined) {
			thread = makeThread(d, bound(), childId);
			made.set(childId, thread);
			thread.catch(() => made.delete(childId));
		}
		return thread;
	};
	const post = async (childId: string, { author, text, key, leafId }: Post): Promise<{ threadId: string }> => {
		const { threadId, seat } = await open(childId);
		const { harness, orchestratorId } = bound();
		const conversationId = author === "team lead" ? seat : orchestratorId;
		const parts = partsOf(d.redact(text).toWellFormed());
		await harness.commit(async (tx) => {
			for (const [at, part] of parts.entries()) {
				const { messageId } = await d.board.post(tx, { conversationId, threadId, text: part, requestId: at === 0 ? key : `${key}:${at}` });
				const mark = markOf(at, leafId);
				if (mark !== undefined) await markPost(tx, childId, messageId, mark);
			}
		}, BACKGROUND_CONTEXT);
		return { threadId };
	};
	const tails = new Map<string, Promise<unknown>>();
	/** Run `job` after every earlier post into this thread, or after `HOLD_MS` of a post that hangs. The place is taken at the call, so posts keep the order of their calls. */
	const inOrder = <T>(childId: string, job: () => Promise<T>): Promise<T> => {
		const before = tails.get(childId) ?? Promise.resolve();
		const next = before.then(job);
		tails.set(childId, before.then(() => atMost(next)).catch(() => {}));
		return next;
	};
	/** A steer does not wait for a post that hangs: it goes with no thread id, and its post lands when the write ends. */
	const postSteer = async (childId: string, text: string, steerId: string) => {
		const posted = inOrder(childId, () => post(childId, { author: "own orchestrator", text, key: `steer:${steerId}` }));
		const inTime = await atMost(posted);
		if (inTime === undefined) posted.catch((error: unknown) => console.error(`A steer of team lead ${childId} is not in its lead thread: ${d.redact(String(error))}`));
		return inTime;
	};
	return {
		bind: (opened: LeadThreadHost) => void (host = opened),
		open,
		postSteer,
		/** Posts after `admitted`, the admission of the stop, has ended. */
		postStop: (childId: string, stop: { text: string; key: string; leafId: string }, admitted: Promise<unknown>) =>
			inOrder(childId, async () => {
				await admitted;
				return post(childId, { author: "team lead", ...stop });
			}),
	};
}
