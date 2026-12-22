import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, defineDoc, type TaskId } from "@earendil-works/pi-durable";
import { closeAttention, findAttention, retireAttention } from "../attention_notification/attention_item.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import type { PressDecision, PressOutcome } from "../engineer_channels/engineer_press.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { HeldPosts } from "./held_post.ts";

/** The press task of each allowed attention item. The item number is in the key, so a post that is held again gets a new task. */
const Presses = defineDoc<{ tasks: Record<string, number> }>({
	kind: "priority.held_post_presses",
	version: 1,
	scope: "session",
	initial: () => ({ tasks: {} }),
	checkpointWhen: () => false,
});

type Press = { host: OversightHost; actionHash: string; number: number };

const pressKey = (p: Press) => `${p.actionHash}#${p.number}`;

function tell(p: Press, decision: PressDecision, told: string): Promise<void> {
	return admitHostInput(p.host.harness, p.host.orchestratorId, told, `press:${pressKey(p)}:${decision}`);
}

/**
 * Claim the held post for one Allow, and make its task in the same commit. A later Allow gets the same task, with `first` false.
 * Undefined: the post is not held any more, so nothing may post it.
 */
function claim(p: Press) {
	return p.host.harness.commit(async (tx) => {
		const presses = await tx.doc(Presses);
		const taken = presses.tasks[pressKey(p)];
		if (taken !== undefined) return { taskId: taken as TaskId<null>, first: false };
		const held = await p.host.harness.snapshot(HeldPosts, p.actionHash, BACKGROUND_CONTEXT);
		if (held?.state !== "held") return undefined;
		const input = { actionHash: p.actionHash, args: structuredClone(held.args) };
		const conversationId = Number(p.host.orchestratorId) as ConversationId;
		const taskId = await tx.createTask(p.host.boardPress, input, { ownership: { kind: "conversation" }, conversationId, background: true });
		presses.tasks[pressKey(p)] = taskId;
		return { taskId, first: true };
	}, BACKGROUND_CONTEXT);
}

/** Board refused the allowed post: close the item, so nothing tries it again. A new attempt is a new `board_post`. */
async function refused(p: Press, reason: string): Promise<void> {
	if ((await findAttention(p.host.harness, p.actionHash))?.number === p.number) {
		await denyHeld(p);
		await closeAttention(p.host.harness, p.actionHash);
	}
	await tell(p, "allow", `The engineer allowed attention item #${p.number} on the web page, but the board refused the post, so nothing was posted: ${reason}`);
}

async function denyHeld(p: Press): Promise<void> {
	const held = await p.host.harness.snapshot(HeldPosts, p.actionHash, BACKGROUND_CONTEXT);
	if (held === undefined) return;
	await p.host.harness.commit(async (tx) => {
		(await tx.doc(HeldPosts, p.actionHash, held)).state = "denied";
	}, BACKGROUND_CONTEXT);
}

async function allow(p: Press): Promise<PressOutcome> {
	const claimed = await claim(p);
	if (claimed === undefined) return "unknown";
	const { outcome } = (await p.host.harness.waitForTask(claimed.taskId, BACKGROUND_CONTEXT)).state;
	if (outcome.status !== "completed") {
		await refused(p, "error" in outcome && outcome.error !== undefined ? outcome.error.message : outcome.status);
		return claimed.first ? "error" : "duplicate";
	}
	await tell(p, "allow", `The engineer allowed attention item #${p.number} on the web page. The post is on the board.`);
	return claimed.first ? "sent" : "duplicate";
}

/** Drop the held post and close its item in one commit, unless an Allow claimed it first. */
async function deny(p: Press): Promise<PressOutcome> {
	const dropped = await p.host.harness.commit(async (tx) => {
		if ((await tx.doc(Presses)).tasks[pressKey(p)] !== undefined) return false;
		const held = await p.host.harness.snapshot(HeldPosts, p.actionHash, BACKGROUND_CONTEXT);
		if (held?.state !== "held") return false;
		(await tx.doc(HeldPosts, p.actionHash, held)).state = "denied";
		await retireAttention(tx, p.actionHash);
		return true;
	}, BACKGROUND_CONTEXT);
	if (!dropped) return "unknown";
	await tell(p, "deny", `The engineer denied attention item #${p.number} on the web page. Nothing was posted on the board.`);
	return "denied";
}

/** The press of the engineer on the attention item of a held board post. */
export function pressHeldPost(host: OversightHost, actionHash: string, number: number, decision: PressDecision): Promise<PressOutcome> {
	const press = { host, actionHash, number };
	return decision === "allow" ? allow(press) : deny(press);
}
