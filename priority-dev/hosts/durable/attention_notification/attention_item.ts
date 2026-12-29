import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type Cursor, defineDoc, defineDocFamily, type Harness, type Storage, type Transaction } from "@earendil-works/pi-durable";
import type { GateDecision, OrchestratorState } from "../steer_gate/steer_gate.ts";
import { attentionLevel, type AttentionLevel } from "./attention_level.ts";

/** The document kind that the waiting-work report reads. A document that is not retired is an open attention item. */
export const ATTENTION_ITEM_KIND = "priority.attention_item";

/**
 * One attention item: the ASK or DENY of the steer gate that waits for the engineer. A host that knows the steer adds what the page shows:
 * the steer text, the reason, a number that counts every item that the store opened, and the time it opened (ms since the epoch).
 * An item with no `childId` is a held board post of the orchestrator (no team lead, and its `text` is the post), or, with `kind` "grant", a held
 * start of a team lead, and its `text` is the task.
 */
export type AttentionItem = {
	childId?: string;
	kind?: "grant";
	/** For a grant item: the task, each name that Allow gives, and the repo. */
	grant?: { task: string; secrets: { name: string; namedBefore: boolean }[]; repo: string | null };
	/** The request id of the Telegram message that started the turn of a grant item. */
	from?: string;
	level: AttentionLevel;
	verdict: "ASK" | "DENY";
	ruleId: string;
	actionHash: string;
	readingHash: string;
	/** The id of a held steer of the orchestrator. The press sends it under this id. */
	steerId?: string;
	text?: string;
	reason?: string;
	number?: number;
	time?: number;
};

/** The steer that the gate blocked, and the clock. With it, `openAttention` writes the text, the reason, the number, and the time. */
export type BlockedSteer = { text: string; now(): number; steerId?: string };

/** What `openAttention` needs besides the decision: the Durable harness, the state that holds the newest Reading of each team lead, and the steer when the host knows it. */
export type AttentionDeps = { harness: Harness; state(): OrchestratorState; steer?: BlockedSteer };

/** How many attention items the store opened. It gives each item its number. */
const AttentionCount = defineDoc<{ opened: number }>({
	kind: "priority.attention_count",
	version: 1,
	scope: "session",
	initial: () => ({ opened: 0 }),
	checkpointWhen: () => false,
});

/** Why the gate waits for the engineer, in one sentence for the page. A decider that answered is named, with its answer, its latency, and why. */
function attentionReason(d: Pick<GateDecision, "verdict" | "ruleId" | "decidedBy">): string {
	if (d.decidedBy !== undefined) {
		const { url, answer, latencyMs, detail } = d.decidedBy;
		const why = detail === `verdict ${answer}` ? "" : ` (${detail})`;
		return `Decider ${url} answered ${answer} in ${latencyMs} ms${why}.`;
	}
	if (d.verdict === "DENY") return `Rule ${d.ruleId} denies this steer.`;
	return d.ruleId === "no-match" ? "No rule matched, so the gate asks you." : `Rule ${d.ruleId} asks you.`;
}

const AttentionItems = defineDocFamily<AttentionItem, AttentionItem>({
	kind: ATTENTION_ITEM_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/**
 * Open the attention item of an ASK or a DENY, keyed by its action hash. Returns the item, or null when the action hash
 * already has an open item (nothing is then written). Throws on an ALLOW, which waits for nobody.
 */
export async function openAttention(d: GateDecision, childId: string | undefined, deps: AttentionDeps): Promise<AttentionItem | null> {
	if (d.verdict === "ALLOW") throw new Error(`An ALLOW decision opens no attention item (action ${d.actionHash})`);
	if ((await deps.harness.snapshot(AttentionItems, d.actionHash, BACKGROUND_CONTEXT)) !== undefined) return null;
	const item: AttentionItem = {
		...(childId === undefined ? {} : { childId }),
		level: attentionLevel(childId === undefined ? undefined : deps.state().newestReadings[childId]),
		verdict: d.verdict,
		ruleId: d.ruleId,
		actionHash: d.actionHash,
		readingHash: d.readingHash,
		...(deps.steer?.steerId === undefined ? {} : { steerId: deps.steer.steerId }),
	};
	const steer = deps.steer;
	await deps.harness.commit(async (tx) => {
		if (steer !== undefined) {
			const count = await tx.doc(AttentionCount);
			count.opened += 1;
			Object.assign(item, { text: steer.text, reason: attentionReason(d), number: count.opened, time: steer.now() });
		}
		await tx.doc(AttentionItems, item.actionHash, item);
	}, BACKGROUND_CONTEXT);
	return item;
}

/** Open the item of a held start in the commit of the caller, with the next number of the store. */
export async function openGrantItem(tx: Transaction, held: Pick<AttentionItem, "actionHash" | "text" | "grant" | "from" | "time">): Promise<AttentionItem> {
	const count = await tx.doc(AttentionCount);
	count.opened += 1;
	const item: AttentionItem = {
		...held,
		kind: "grant",
		level: attentionLevel(undefined),
		verdict: "ASK",
		ruleId: "grant",
		readingHash: "",
		reason: "The message that started this turn does not give it.",
		number: count.opened,
	};
	await tx.doc(AttentionItems, item.actionHash, item);
	return item;
}

/** Say on an open item why it waits now. */
export async function setAttentionReason(tx: Transaction, item: Readonly<AttentionItem>, reason: string): Promise<void> {
	(await tx.doc(AttentionItems, item.actionHash, item)).reason = reason;
}

/** Retire the item of an action hash, so the waiting-work report no longer lists it. */
export async function closeAttention(harness: Harness, actionHash: string): Promise<void> {
	await harness.commit((tx) => retireAttention(tx, actionHash), BACKGROUND_CONTEXT);
}

/** `closeAttention` inside a commit of the caller. */
export async function retireAttention(tx: Transaction, actionHash: string): Promise<void> {
	await tx.retireDoc(AttentionItems, actionHash);
}

/** Every open item of the store. */
export async function openAttentionItems(harness: Harness, storage: Storage): Promise<Readonly<AttentionItem>[]> {
	const items: Readonly<AttentionItem>[] = [];
	let cursor: Cursor | undefined;
	do {
		const page = await storage.scanDocuments({ scope: { kind: "session" }, at: "current", kind: ATTENTION_ITEM_KIND }, 100, cursor, BACKGROUND_CONTEXT);
		for (const { key } of page.items) {
			const item = await findAttention(harness, key!);
			if (item !== undefined) items.push(item);
		}
		cursor = page.next;
	} while (cursor !== undefined);
	return items;
}

/** The open item of an action hash, or undefined when the store has none open. */
export function findAttention(harness: Harness, actionHash: string): Promise<Readonly<AttentionItem> | undefined> {
	return harness.snapshot(AttentionItems, actionHash, BACKGROUND_CONTEXT);
}
