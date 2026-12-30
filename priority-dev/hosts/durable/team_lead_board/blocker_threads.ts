// The blockers of the team leads: the board post of one `raise_blocker` call, and which team lead raised each thread.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { Member } from "./members.ts";
import { BLOCKER_CALL_ID } from "./bridge_model.ts";
import type { BoardArgs } from "./team_lead_board_contract.ts";

export const BLOCKER_ACTION = "raise_blocker";

export const BLOCKER_THREADS_KIND = "priority.blocker_threads";

/** The team lead id by the id of the blocker thread that it raised. */
const BlockerThreads = defineDoc<{ raisers: Record<string, string> }>({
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
 * Keep the raiser in the commit of a post of a team lead, when the tool call of that post raises a blocker. The call that made the
 * post says so itself: an earlier call of the lead that overran its budget can still run.
 */
export async function keepRaiser(tx: Transaction, childId: string, callId: string, threadId: string): Promise<void> {
	if (callId.startsWith(BLOCKER_CALL_ID)) (await tx.doc(BlockerThreads)).raisers[threadId] = childId;
}

export const blockerText = (args: BoardArgs) => `Problem: ${args["problem"]}\nTried: ${args["tried"]}\nNeed: ${args["need"]}`;

/** The board post of a blocker, or why there is none: `to` names a member other than the caller. Without it, the orchestrator. */
export function blockerPost(args: BoardArgs, members: Member[]): BoardArgs | string {
	const to = args["to"] ?? "orchestrator";
	const member = members.find((one) => one.name === to && !one.you);
	if (member === undefined) return `\`to\` must name another member. The members are: ${members.map((one) => one.name).join(", ")}`;
	return { action: "post", new_channel_name: "blockers", text: blockerText(args), agents_to_notify: [member.address] };
}
