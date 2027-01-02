import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness, Transaction } from "@earendil-works/pi-durable";
import type { createBoard } from "@howaboua/pi-durable-board";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import { escapeAttribute } from "../stop_delivery/team_lead_data_quote.ts";
import { quoteJson } from "../team_lead_board/team_lead_board.ts";
import { type DroppedNotices, type LeadSteerDeps, leadSteers } from "./lead_steers/lead_steers.ts";
import { ORCHESTRATOR_ADDRESS, outboxTool, type WakeEntry, WakeOutbox } from "./wake_outbox.ts";

/** A wake waits this long after a post, so that posts close together share one input. */
const JOIN_MS = 5000;
/**
 * The most characters that one input of posts holds. A model reads an input whole, so an input with no end would not fit its
 * context window; this is about 50,000 tokens. One post is never split, so a longer post is an input of its own.
 */
const MAX_INPUT_CHARS = 200_000;

export type WakeOptions = {
	/** Runs `run` after `ms` milliseconds, and answers the cancel. Omitted: setTimeout. */
	setTimer?(run: () => unknown, ms: number): () => void;
};

const defaultTimer = (run: () => unknown, ms: number) => {
	const timer = setTimeout(run, ms);
	return () => clearTimeout(timer);
};

const block = (e: WakeEntry) =>
	`<board-data author="${escapeAttribute(e.author)}" thread="${escapeAttribute(e.thread)}" message="${escapeAttribute(e.id)}">\n${quoteJson(e.text)}\n</board-data>`;

type Group = { id: string; ownerId: string; members: string[]; input: string };

/**
 * Freeze the waiting posts of one owner as one group, in post order, once the oldest one waited JOIN_MS: as many as MAX_INPUT_CHARS holds. A
 * group that is already frozen goes again first and unchanged, so its request id still names the same input.
 */
async function freeze(tx: Transaction, now: number, chiefId: string, ownerId: string): Promise<Group | undefined> {
	const waiting = Object.values((await tx.doc(WakeOutbox)).entries)
		.filter((e) => ownerOf(e, chiefId) === ownerId)
		.sort((a, b) => a.at - b.at);
	let id = waiting.find((e) => e.group !== undefined)?.group;
	if (id === undefined) {
		const first = waiting[0];
		if (first === undefined || now < first.at + JOIN_MS) return undefined;
		id = first.id;
		// The first block has no line break before it.
		let size = -1;
		for (const entry of waiting) {
			size += 1 + block(entry).length;
			if (size > MAX_INPUT_CHARS && entry !== first) break;
			entry.group = id;
		}
	}
	const members = waiting.filter((e) => e.group === id);
	return { id, ownerId, members: members.map((e) => e.id), input: members.map(block).join("\n") };
}

/**
 * The wakes of board posts. `tool` wraps the `board` tool: a post that names the orchestrator enters the outbox, and a
 * post that names a team lead keeps its steer. `start` sends what an earlier host left, and the wake of each later post.
 */
export function boardWake(o: WakeOptions & Omit<LeadSteerDeps, "orchestrator"> & { now(): number; redact(text: string): string; leadName(childId: string): string | undefined; allowRoot?(orchestratorId?: string): Promise<boolean> }) {
	const setTimer = o.setTimer ?? defaultTimer;
	let target: { harness: Harness; orchestratorId: string } | undefined;
	let queue = Promise.resolve();
	let scheduled = false;
	const orchestrator: DroppedNotices = {
		idle: async (orchestratorId?: string) => {
			// Read before the commit: inside one, this read would wait for the commit itself.
			const conversation = (await target!.harness.conversation(Number(orchestratorId ?? target!.orchestratorId) as ConversationId, BACKGROUND_CONTEXT))!;
			await conversation.waitForIdle(BACKGROUND_CONTEXT);
			return async (tx, text, requestId) => void (await conversation.admit(tx, { type: "input", content: o.redact(text), requestId, whenBusy: "followUp" }));
		},
		name: o.leadName,
	};
	const steers = leadSteers({ route: o.route, state: o.state, policy: o.policy, ask: o.ask, running: o.running, orchestrator, setTimer, now: o.now, ...(o.allowLead === undefined ? {} : { allowLead: o.allowLead }), ...(o.allowRoot === undefined ? {} : { allowRoot: o.allowRoot }), ...(o.leadOwner === undefined ? {} : { leadOwner: o.leadOwner }) });

	const dueOwner = async (harness: Harness, chiefId: string): Promise<string | undefined> => {
		const box = await harness.snapshot(WakeOutbox, BACKGROUND_CONTEXT);
		const entries = Object.values(box?.entries ?? {}).sort((a, b) => a.at - b.at);
		const owners = [...new Set(entries.filter((e) => e.group !== undefined || o.now() >= e.at + JOIN_MS).map((e) => ownerOf(e, chiefId)))];
		for (const ownerId of owners) {
			if (o.allowRoot === undefined || (await o.allowRoot(ownerId))) return ownerId;
		}
		return undefined;
	};

	/** The posts stay in the outbox while the owner orchestrator has a run, so its next turn gets all of them together. */
	const drain = async () => {
		const { harness, orchestratorId: chiefId } = target!;
		for (;;) {
			const ownerId = await dueOwner(harness, chiefId);
			if (ownerId === undefined) return;
			const conv = await harness.conversation(Number(ownerId) as ConversationId, BACKGROUND_CONTEXT);
			await conv?.waitForIdle(BACKGROUND_CONTEXT);
			if (o.allowRoot !== undefined && !(await o.allowRoot(ownerId))) continue;
			const group = await harness.commit((tx) => freeze(tx, o.now(), chiefId, ownerId), BACKGROUND_CONTEXT);
			if (group === undefined) continue;
			await admitHostInput(harness, group.ownerId, group.input, `board:${group.id}`);
			await harness.commit(async (tx) => {
				const box = await tx.doc(WakeOutbox);
				for (const id of group.members) delete box.entries[id];
			}, BACKGROUND_CONTEXT);
		}
	};
	/** One drain waits behind the running one at most: it takes every post that is due. */
	const wakeUp = () => {
		if (scheduled) return;
		scheduled = true;
		queue = queue
			.then(() => {
				scheduled = false;
				return drain();
			})
			.catch((error: unknown) => console.error("A board wake was not sent:", error));
	};
	const later = (entry: WakeEntry) => {
		const ms = entry.group === undefined ? Math.max(0, entry.at + JOIN_MS - o.now()) : 0;
		setTimer(() => {
			// A timer can fire 1 ms early, and `freeze` then skips the entry. A frozen entry does not wait.
			if (entry.group === undefined && o.now() < entry.at + JOIN_MS) return later(entry);
			wakeUp();
		}, ms);
	};

	return {
		/** A run of a team lead ended, so its kept steers can go. */
		leadStopped: steers.posted,
		tool: (tool: ReturnType<typeof createBoard>["tool"]) => outboxTool(tool, { now: o.now, redact: o.redact, posted: later, namedLeads: steers.posted, ...(o.leadOwner === undefined ? {} : { leadOwner: o.leadOwner }) }),
		async start(harness: Harness, orchestratorId: string): Promise<void> {
			target = { harness, orchestratorId };
			// An entry that names only team leads is from an older host. Its steer is stale, so it is dropped.
			const entries = await harness.commit(async (tx) => {
				const box = await tx.doc(WakeOutbox);
				for (const [id, entry] of Object.entries(box.entries)) if (!entry.notify.includes(ORCHESTRATOR_ADDRESS)) delete box.entries[id];
				return Object.values(box.entries).map(({ id, at, group, orchestratorId }) => ({ id, at, group, ...(orchestratorId === undefined ? {} : { orchestratorId }) }) as WakeEntry);
			}, BACKGROUND_CONTEXT);
			for (const entry of entries) later(entry);
			await steers.start(harness);
		},
	};
}
