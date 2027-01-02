import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type Cursor, defineDoc, defineDocFamily, type Harness, type Storage, type Transaction } from "@earendil-works/pi-durable";
import type { GateDecision, OrchestratorState } from "../steer_gate/steer_gate.ts";
import { attentionLevel, type AttentionLevel } from "./attention_level.ts";

/** The document kind that the waiting-work report reads. A document that is not retired is an open attention item. */
export const ATTENTION_ITEM_KIND = "priority.attention_item";

/**
 * One attention item: the ASK or DENY of the steer gate that waits for the engineer. A host that knows the steer adds what the page shows:
 * the steer text, the reason, and the time it opened (ms since the epoch). `number` counts every item that the store opened.
 * With `kind` "question" or "process-exit" it asks the engineer, with or with no team lead, and its `text` is the question.
 * With `kind` "grant" it is a held start of a team lead, and its `text` is the task. Another item with no `childId` is a held board post of
 * the orchestrator, and its `text` is the post.
 */
export type AttentionItem = {
	childId?: string;
	orchestratorId?: string;
	kind?: "grant" | "question" | "process-exit" | "cost-target" | "secret-push-blocked";
	/** The name of a question item that the host opens by itself: the page shows it in place of the kind. */
	label?: "Silent stop";
	/** For a grant item: the task, each name that Allow gives, and the repo. */
	grant?: { task: string; secrets: { name: string; namedBefore: boolean }[]; repo: string | null };
	/** The request id of the Telegram message that started the turn of a grant or question item. */
	from?: string;
	/** The text of a question item is an answer of the orchestrator, which the Telegram gateway can send itself. */
	inReply?: true;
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

/** The steer that the gate blocked, and the clock. With it, `openAttention` writes the text, the reason, and the time. */
export type BlockedSteer = { text: string; now(): number; steerId?: string };

/** What `openAttention` needs besides the decision: the Durable harness, the state that holds the newest Reading of each team lead, and the steer when the host knows it. */
export type AttentionDeps = { harness: Harness; state(): OrchestratorState; steer?: BlockedSteer; orchestratorId?: string };

/** How many attention items and start cards the store opened. It gives each item or card its number. */
const AttentionCount = defineDoc<{ opened: number }>({
	kind: "priority.attention_count",
	version: 1,
	scope: "session",
	initial: () => ({ opened: 0 }),
	checkpointWhen: () => false,
});

/** Reserve and return the next sequential number shared across attention items and start cards. */
export async function nextItemNumber(tx: Transaction): Promise<number> {
	const count = await tx.doc(AttentionCount);
	count.opened += 1;
	return count.opened;
}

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
		...(deps.orchestratorId === undefined ? {} : { orchestratorId: deps.orchestratorId }),
		level: attentionLevel(childId === undefined ? undefined : deps.state().newestReadings[childId]),
		verdict: d.verdict,
		ruleId: d.ruleId,
		actionHash: d.actionHash,
		readingHash: d.readingHash,
		...(deps.steer?.steerId === undefined ? {} : { steerId: deps.steer.steerId }),
	};
	const steer = deps.steer;
	await deps.harness.commit(async (tx) => {
		item.number = await nextItemNumber(tx);
		if (steer !== undefined) Object.assign(item, { text: steer.text, reason: attentionReason(d), time: steer.now() });
		await tx.doc(AttentionItems, item.actionHash, item);
	}, BACKGROUND_CONTEXT);
	return item;
}

/** Open the item of a held start in the commit of the caller, with the next number of the store. */
export async function openGrantItem(tx: Transaction, held: Pick<AttentionItem, "actionHash" | "text" | "grant" | "from" | "time" | "orchestratorId">): Promise<AttentionItem> {
	const item: AttentionItem = {
		...held,
		kind: "grant",
		level: attentionLevel(undefined),
		verdict: "ASK",
		ruleId: "grant",
		readingHash: "",
		reason: "The message that started this turn does not give it.",
		number: await nextItemNumber(tx),
	};
	await tx.doc(AttentionItems, item.actionHash, item);
	return item;
}

/** True for an item that asks the engineer. It has no Allow. */
export const isAsk = (item: Pick<AttentionItem, "kind">) => item.kind === "question" || item.kind === "process-exit";

/** Open a question item in the commit of the caller, with the next number of the store. */
export async function openAskItem(tx: Transaction, ask: Omit<AttentionItem, "verdict" | "ruleId" | "readingHash" | "number">): Promise<AttentionItem> {
	const item: AttentionItem = { ...ask, verdict: "ASK", ruleId: "escalation", readingHash: "", number: await nextItemNumber(tx) };
	await tx.doc(AttentionItems, item.actionHash, item);
	return item;
}

async function openIdempotentItem(tx: Transaction, seed: AttentionItem): Promise<AttentionItem | null> {
	const doc = await tx.doc(AttentionItems, seed.actionHash, { ...seed, number: 0 });
	if (doc.number !== 0) return null;
	doc.number = await nextItemNumber(tx);
	return JSON.parse(JSON.stringify(doc)) as AttentionItem;
}

/** Open a `cost-target` attention item if not already open for `actionHash`. Returns the item when newly opened, or null if already open. */
export function openCostTargetItem(tx: Transaction, costTarget: Pick<AttentionItem, "actionHash" | "childId" | "orchestratorId" | "text" | "reason" | "time">): Promise<AttentionItem | null> {
	return openIdempotentItem(tx, { ...costTarget, kind: "cost-target", level: attentionLevel(undefined), verdict: "ASK", ruleId: "cost-target", readingHash: "" });
}

/** Open a `secret-push-blocked` attention item if not already open for `actionHash`. Returns the item when newly opened, or null if already open. */
export function openSecretPushBlockedItem(
	tx: Transaction,
	blocked: Pick<AttentionItem, "actionHash" | "childId" | "orchestratorId" | "text" | "reason" | "time"> & { level?: AttentionLevel },
): Promise<AttentionItem | null> {
	return openIdempotentItem(tx, { ...blocked, kind: "secret-push-blocked", level: blocked.level ?? attentionLevel(undefined), verdict: "DENY", ruleId: "secret-scan", readingHash: "" });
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
