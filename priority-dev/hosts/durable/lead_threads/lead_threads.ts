// The lead thread of each team lead (ADR-0065): one lasting board thread, in which the host posts each steer and each stop.
// The host picks the conversation that posts, so the host alone sets the role of an author.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import type { createBoard } from "@howaboua/pi-durable-board";
import { ORCHESTRATOR_ADDRESS } from "../board_wake/wake_outbox.ts";
import { runSeatCall } from "../team_lead_board/seat.ts";
import { keepThread, markPost, type PostMark } from "./lead_thread_record.ts";
import { keepMissingStop } from "./missing_stop.ts";
import { dropOwed, keepOwed, markBehind, type OwedPost, owedPosts } from "./owed_post.ts";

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
	owner?(childId: string): string | undefined;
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
const LATE = `The lead thread is behind: the write of this post has not ended after ${HOLD_MS / 1000} seconds.`;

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
const ownerConvId = async (d: LeadThreadDeps, host: LeadThreadHost, childId: string): Promise<ConversationId> => {
	const owner = d.owner?.(childId);
	if (owner === undefined) return host.orchestratorId;
	const target = Number(owner) as ConversationId;
	return (await host.harness.conversation(target, BACKGROUND_CONTEXT)) !== undefined ? target : host.orchestratorId;
};

async function makeThread(d: LeadThreadDeps, host: LeadThreadHost, childId: string) {
	const name = d.name(childId);
	if (name === undefined) throw new Error(`Unknown team lead ${childId}`);
	const seat = await host.seats.open(childId);
	const thread = { conversationId: await ownerConvId(d, host, childId), key: `lead:${childId}`, channel: LEAD_CHANNEL, text: `Lead thread of ${d.redact(name)}.` };
	const { threadId } = await host.harness.commit(async (tx) => {
		const made = await d.board.ensureThread(tx, thread);
		await keepThread(tx, childId, made.threadId);
		return made;
	}, BACKGROUND_CONTEXT);
	const unsubscribed = await runSeatCall(host.harness, seat, `lead-thread:${childId}`, { action: "unsubscribe", thread_id: threadId, target_agent: ORCHESTRATOR_ADDRESS });
	if (!unsubscribed.ok) throw new Error(`The lead thread of team lead ${childId} is not set up: ${unsubscribed.reason}`);
	return { threadId, seat };
}

/** One post of a lead thread. A repeat of one `key` posts nothing again. `mark` says which stop or steer the post is. */
type Post = { author: AuthorRole; text: string; key: string; mark: PostMark };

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
	const post = async (childId: string, { author, text, key, mark }: Post): Promise<{ threadId: string }> => {
		const { threadId, seat } = await open(childId);
		const { harness } = bound();
		const conversationId = author === "team lead" ? seat : await ownerConvId(d, bound(), childId);
		const parts = partsOf(d.redact(text).toWellFormed());
		await harness.commit(async (tx) => {
			for (const [at, part] of parts.entries()) {
				const { messageId } = await d.board.post(tx, { conversationId, threadId, text: part, requestId: at === 0 ? key : `${key}:${at}` });
				await markPost(tx, childId, messageId, at === 0 ? mark : { more: true });
			}
			await dropOwed(tx, childId, key);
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
	/** A steer whose write failed stays owed, and the next host posts it. A stop gets an entry that stands for its post. */
	const failed = (childId: string, key: string, { mark, text, time }: OwedPost, error: unknown): Promise<void> => {
		const cause = d.redact(String(error));
		console.error(`A ${"stop" in mark ? "stop" : "steer"} of team lead ${childId} is not in its lead thread: ${cause}`);
		const { harness } = bound();
		if (!("stop" in mark)) return markBehind(harness, childId, key, `The lead thread is behind: the write of this post failed: ${cause}`);
		return keepMissingStop(harness, childId, mark.stop, { text: `This stop could not be posted here: ${cause}\n\n${text}`, time }, key);
	};
	/**
	 * Post an owed post, after `ready` and in the order of the calls. Answers undefined when it has not ended after `HOLD_MS`: the record
	 * then says that the thread is behind, and the post lands when the write ends.
	 */
	const send = async (childId: string, key: string, owed: OwedPost, ready: Promise<unknown>) => {
		const author: AuthorRole = "stop" in owed.mark ? "team lead" : "own orchestrator";
		const posted = inOrder(childId, async () => {
			await ready;
			return post(childId, { author, text: owed.text, key, mark: owed.mark });
		});
		const report = (error: unknown) => failed(childId, key, owed, error);
		let inTime: { threadId: string } | undefined;
		try {
			inTime = await atMost(posted);
		} catch (error) {
			await report(error);
			throw error;
		}
		if (inTime !== undefined) return inTime;
		posted.catch(report);
		await markBehind(bound().harness, childId, key, LATE);
		return undefined;
	};
	/** `failed` has the error of a post that nothing waits for. */
	const sendOn = (...post: Parameters<typeof send>) => void send(...post).catch(() => {});
	/** A steer does not wait for a post that hangs: it goes with no thread id. */
	const postSteer = (childId: string, text: string, steerId: string) => {
		const key = `steer:${steerId}`;
		const owed = { mark: { steer: steerId }, text: d.redact(text), time: Date.now() };
		return send(childId, key, owed, keepOwed(bound().harness, childId, key, owed));
	};
	/** Keeps the stop as owed, then runs `admit`, the admission of the stop, and posts after it. Answers what `admit` answers. */
	const postStop = <T>(childId: string, stop: { text: string; key: string; leafId: string; time: number }, admit: () => Promise<T>): Promise<T> => {
		const owed = { mark: { stop: stop.leafId }, text: d.redact(stop.text), time: stop.time };
		const admitted = keepOwed(bound().harness, childId, stop.key, owed).then(admit);
		sendOn(childId, stop.key, owed, admitted);
		return admitted;
	};
	/** Post what an earlier host still owes, in the order of its time. No post is awaited. */
	const postOwed = async () => {
		const owed = Object.entries(await owedPosts(bound().harness)).flatMap(([childId, posts]) => Object.entries(posts).map(([key, post]) => ({ childId, key, post })));
		for (const { childId, key, post } of owed.sort((a, b) => a.post.time - b.post.time)) sendOn(childId, key, { ...post }, Promise.resolve());
	};
	return { bind: (opened: LeadThreadHost) => void (host = opened), open, postSteer, postStop, postOwed };
}
