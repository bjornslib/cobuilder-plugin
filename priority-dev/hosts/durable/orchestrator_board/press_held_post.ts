import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, defineDoc, type TaskId, type Transaction } from "@earendil-works/pi-durable";
import { type AttentionItem, findAttention } from "../attention_notification/attention_item.ts";
import { type Closing, closeItemIn } from "../attention_notification/closed_item.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import type { PressDecision, PressOutcome } from "../engineer_channels/engineer_press.ts";
import { ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { HeldPosts } from "./held_post.ts";

/**
 * The presses of the engineer on held posts: the press task of each Allow, and each Deny. The item number is in the key,
 * so a post that is held again gets a new press. A store from before the Deny record has no `denied`.
 */
const Presses = defineDoc<{ tasks: Record<string, number>; denied?: Record<string, true> }>({
	kind: "priority.held_post_presses",
	version: 1,
	scope: "session",
	initial: () => ({ tasks: {} }),
	checkpointWhen: () => false,
});

type Press = { host: OversightHost; actionHash: string; number: number };
type Item = Readonly<AttentionItem> | undefined;

const pressKey = (p: { actionHash: string; number: number }) => `${p.actionHash}#${p.number}`;

/** True when an Allow already claimed this item, so its press task posts it. */
export async function claimedByPress(tx: Transaction, actionHash: string, number: number): Promise<boolean> {
	return (await tx.doc(Presses)).tasks[pressKey({ actionHash, number })] !== undefined;
}

async function tell(p: Press, decision: PressDecision, told: string): Promise<void> {
	const seen = await heldPost(p);
	const item = seen === undefined ? await findAttention(p.host.harness, p.actionHash) : undefined;
	const targetId = ownerOf(seen ?? item ?? {}, p.host.orchestratorId);
	return admitHostInput(p.host.harness, targetId, told, `press:${pressKey(p)}:${decision}`);
}

/** Read the held post before a commit: a snapshot inside `harness.commit` can wait on the commit itself. */
const heldPost = (p: Press) => p.host.harness.snapshot(HeldPosts, p.actionHash, BACKGROUND_CONTEXT);

/**
 * True when the post still waits for a press. A decided post has no press left to take, so the same commit retires its
 * leftover item. Only for a press with no task of its own: a press task handles the item itself.
 */
async function stillHeld(tx: Transaction, p: Press, seen: NonNullable<Awaited<ReturnType<typeof heldPost>>>, item: Item): Promise<boolean> {
	const { state } = await tx.doc(HeldPosts, p.actionHash, seen);
	if (state === "held") return true;
	const reason = state === "posted" ? "allowed" : "denied";
	await closeItemIn(tx, p.actionHash, item, { reason, by: "host", closedAt: p.host.steering.now(), answer: "The post was decided before." });
	return false;
}

/**
 * Claim the held post for one Allow, and make its task in the same commit. A later Allow gets the same task, with `first` false.
 * Undefined: the post is not held any more, so nothing may post it.
 */
async function claim(p: Press) {
	const seen = await heldPost(p);
	const item = await findAttention(p.host.harness, p.actionHash);
	const pressedAt = p.host.steering.now();
	return p.host.harness.commit(async (tx) => {
		const presses = await tx.doc(Presses);
		const taken = presses.tasks[pressKey(p)];
		if (taken !== undefined) return { taskId: taken as TaskId<null>, first: false };
		if (seen === undefined || !(await stillHeld(tx, p, seen, item))) return undefined;
		const input = { actionHash: p.actionHash, args: structuredClone(seen.args), pressedAt, ...(item === undefined ? {} : { item: structuredClone(item) as AttentionItem }) };
		const conversationId = Number(ownerOf(seen ?? item ?? {}, p.host.orchestratorId)) as ConversationId;
		const taskId = await tx.createTask(p.host.boardPress, input, { ownership: { kind: "conversation" }, conversationId, background: true });
		presses.tasks[pressKey(p)] = taskId;
		return { taskId, first: true };
	}, BACKGROUND_CONTEXT);
}

/** The press posted nothing: deny the post and close its item in one commit, so nothing tries it again. A new attempt is a new `board_post`. */
async function dropUnposted(p: Press, why: string): Promise<void> {
	const item = await findAttention(p.host.harness, p.actionHash);
	if (item?.number !== p.number) return;
	const seen = await heldPost(p);
	if (seen === undefined) return;
	const closing: Closing = { reason: "withdrawn", by: "host", closedAt: p.host.steering.now(), answer: p.host.redact(why) };
	await p.host.harness.commit(async (tx) => {
		const held = await tx.doc(HeldPosts, p.actionHash, seen);
		if (held.state !== "held") return;
		held.state = "denied";
		await closeItemIn(tx, p.actionHash, item, closing);
	}, BACKGROUND_CONTEXT);
}

/** Wait for the press task, then tell the orchestrator how it ended. A repeat tells nothing twice. True: the post is on the board. */
async function settle(p: Press, taskId: TaskId<null>): Promise<boolean> {
	const { outcome } = (await p.host.harness.waitForTask(taskId, BACKGROUND_CONTEXT)).state;
	const allowed = `The engineer allowed attention item #${p.number} on the web page`;
	if (outcome.status === "completed") {
		await tell(p, "allow", `${allowed}. The post is on the board.`);
		return true;
	}
	const why = "error" in outcome && outcome.error !== undefined ? outcome.error.message : outcome.status;
	const ended = outcome.status === "aborted" ? "the post was aborted, so nothing was posted." : `the board refused the post, so nothing was posted: ${why}`;
	await dropUnposted(p, `Nothing was posted: ${why}`);
	await tell(p, "allow", `${allowed}, but ${ended}`);
	return false;
}

async function allow(p: Press): Promise<PressOutcome> {
	const claimed = await claim(p);
	if (claimed === undefined) return "unknown";
	const posted = await settle(p, claimed.taskId);
	if (!claimed.first) return "duplicate";
	return posted ? "sent" : "error";
}

const tellDenied = (p: Press) => tell(p, "deny", `The engineer denied attention item #${p.number} on the web page. Nothing was posted on the board.`);

/** The press that a key of `Presses` names. */
function pressOf(host: OversightHost, key: string): Press {
	const [actionHash, number] = key.split("#") as [string, string];
	return { host, actionHash, number: Number(number) };
}

/**
 * After a restart, no press call waits for the tasks of the earlier Allows, and a Deny may not have reached the orchestrator.
 * Wait for each task again and tell how it ended, and tell each Deny. The request id of a telling keeps it to once.
 */
export async function settleEarlierPresses(host: OversightHost): Promise<void> {
	const presses = await host.harness.snapshot(Presses, BACKGROUND_CONTEXT);
	const allowed = Object.entries(presses?.tasks ?? {}).map(([key, taskId]) => settle(pressOf(host, key), taskId as TaskId<null>));
	const denied = Object.keys(presses?.denied ?? {}).map((key) => tellDenied(pressOf(host, key)));
	await Promise.all([...allowed, ...denied]);
}

/** Drop the held post and close its item in one commit, unless an Allow claimed it first. */
async function deny(p: Press): Promise<PressOutcome> {
	const seen = await heldPost(p);
	const item: Item = await findAttention(p.host.harness, p.actionHash);
	const closing: Closing = { reason: "denied", by: "engineer", closedAt: p.host.steering.now(), answer: "Nothing was posted." };
	const dropped = await p.host.harness.commit(async (tx) => {
		if (seen === undefined) return false;
		const presses = await tx.doc(Presses);
		if (presses.tasks[pressKey(p)] !== undefined) return false;
		if (!(await stillHeld(tx, p, seen, item))) return false;
		(await tx.doc(HeldPosts, p.actionHash, seen)).state = "denied";
		presses.denied = { ...presses.denied, [pressKey(p)]: true };
		await closeItemIn(tx, p.actionHash, item, closing);
		return true;
	}, BACKGROUND_CONTEXT);
	if (!dropped) return "unknown";
	await tellDenied(p);
	return "denied";
}

/** The press of the engineer on the attention item of a held board post. */
export function pressHeldPost(host: OversightHost, actionHash: string, number: number, decision: PressDecision): Promise<PressOutcome> {
	const press = { host, actionHash, number };
	return decision === "allow" ? allow(press) : deny(press);
}
