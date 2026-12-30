// The blockers of the team leads: the board post of one `raise_blocker` call, which team lead raised each thread, and whether it has a reply.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { Member } from "./members.ts";
import { BLOCKER_CALL_ID } from "./bridge_model.ts";
import type { BoardArgs } from "./team_lead_board_contract.ts";

export const BLOCKER_ACTION = "raise_blocker";

export const BLOCKER_THREADS_KIND = "priority.blocker_threads";

/**
 * The team lead id by the id of the blocker thread that it raised, the time of each thread, and the threads that someone else answered.
 * A store of an earlier version holds no `opened` and no `replied`.
 */
const BlockerThreads = defineDoc<{ raisers: Record<string, string>; opened?: Record<string, number>; replied?: Record<string, true> }>({
	kind: BLOCKER_THREADS_KIND,
	version: 1,
	scope: "session",
	initial: () => ({ raisers: {} }),
	checkpointWhen: () => false,
});

/** The id of the team lead that raised this thread, when a blocker started it. */
export async function blockerRaiser(harness: Harness, threadId: string): Promise<string | undefined> {
	return (await harness.snapshot(BlockerThreads, BACKGROUND_CONTEXT))?.raisers[threadId];
}

/** The same as `blockerRaiser`, read in a commit. */
export async function raiserIn(tx: Transaction, threadId: string): Promise<string | undefined> {
	return (await tx.doc(BlockerThreads)).raisers[threadId];
}

/**
 * Keep the raiser and the time in the commit of a post of a team lead, when the tool call of that post raises a blocker. The call that made the
 * post says so itself: an earlier call of the lead that overran its budget can still run.
 */
export async function keepRaiser(tx: Transaction, childId: string, callId: string, threadId: string, at: number): Promise<void> {
	if (!callId.startsWith(BLOCKER_CALL_ID)) return;
	const threads = await tx.doc(BlockerThreads);
	threads.raisers[threadId] = childId;
	// Two statements: `??=` answers the plain object, and a write to it does not reach the document.
	threads.opened ??= {};
	threads.opened[threadId] = at;
}

/** Keep the reply to a blocker thread, in the commit of the post. `sender` is the team lead that sends it, or undefined for another member. */
export async function keepReply(tx: Transaction, sender: string | undefined, threadId: string): Promise<void> {
	const threads = await tx.doc(BlockerThreads);
	const raiser = threads.raisers[threadId];
	if (raiser === undefined || raiser === sender) return;
	threads.replied ??= {};
	threads.replied[threadId] = true;
}

/** The newest blocker thread that this team lead raised and that no one else answered. */
export async function openBlocker(harness: Harness, childId: string): Promise<string | undefined> {
	const threads = await harness.snapshot(BlockerThreads, BACKGROUND_CONTEXT);
	const open = Object.entries(threads?.raisers ?? {}).filter(([id, raiser]) => raiser === childId && threads!.replied?.[id] !== true);
	return open.toSorted(([a], [b]) => (threads!.opened?.[b] ?? 0) - (threads!.opened?.[a] ?? 0))[0]?.[0];
}

export const blockerText = (args: BoardArgs) => `Problem: ${args["problem"]}\nTried: ${args["tried"]}\nNeed: ${args["need"]}`;

/** The board post of a blocker, or why there is none: `to` names a member other than the caller. Without it, the orchestrator. */
export function blockerPost(args: BoardArgs, members: Member[]): BoardArgs | string {
	const to = args["to"] ?? "orchestrator";
	const member = members.find((one) => one.name === to && !one.you);
	if (member === undefined) return `\`to\` must name another member. The members are: ${members.map((one) => one.name).join(", ")}`;
	return { action: "post", new_channel_name: "blockers", text: blockerText(args), agents_to_notify: [member.address] };
}
