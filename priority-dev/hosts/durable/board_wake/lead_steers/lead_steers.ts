import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { Policy } from "../../../../core/policy_execution/priority_policy.ts";
import { boardSteerGate, type GateDecision, type OrchestratorState } from "../../steer_gate/steer_gate.ts";
import type { TeamLeadRoute } from "../../stop_delivery/team_lead_route.ts";
import { waitingLeadsIn } from "../../waiting_lead/waiting_state.ts";
import { type BoardSteer, boardSteerOf, isFixedLine, joinedSteer, sendLeadSteer } from "./send_lead_steer.ts";

/** The steers that are not yet decided, one for each (lead, thread, last message id). It is apart from the outbox of the orchestrator, so the end of an orchestrator wake loses no steer. */
const LeadSteers = defineDoc<{ pending: Record<string, BoardSteer> }>({
	kind: "priority.board_lead_steers",
	version: 1,
	scope: "session",
	initial: () => ({ pending: {} }),
	checkpointWhen: () => false,
});

/** Keep the steer of each named lead, in the commit of the post. */
export async function keepLeadSteers(tx: Transaction, childIds: string[], threadId: string, messageId: string): Promise<void> {
	const box = await tx.doc(LeadSteers);
	for (const childId of childIds) box.pending[`${childId} ${threadId} ${messageId}`] = boardSteerOf(childId, threadId, messageId);
}

export type LeadSteerDeps = {
	route: Pick<TeamLeadRoute, "steer" | "turnRunning">;
	/** The known team leads, read at each decision. */
	state(): OrchestratorState;
	/** The policy of this moment. Undefined: PRIORITY_POLICY. */
	policy(): Policy | undefined;
	/** Opens the attention item of a steer that the gate keeps for the engineer. */
	ask(decision: GateDecision, steer: BoardSteer): Promise<void>;
	/** False when the process of the team lead does not run. */
	running(childId: string): boolean;
	/** Tells the orchestrator of a steer to a team lead that does not run. A repeat for one steer tells nothing more. */
	dropped(steer: BoardSteer): Promise<void>;
};

/** The Reading that may hold a steer of a lead. One that is not there yet holds nothing. */
const holdingReading = (lead: Awaited<ReturnType<typeof waitingLeadsIn>>[string] | undefined) => (lead === undefined || lead.reading ? null : lead.newest);

type Taken = { send?: BoardSteer; ask?: { key: string; steer: BoardSteer; decision: GateDecision }; drop?: { key: string; steer: BoardSteer } };

/**
 * Take the pending steers of the first lead that has no run, and answer what to do with them. The steers of a lead with a run stay.
 * A reading that is not there yet holds nothing. The steers to send leave the store before the send, so a kill cannot send them
 * twice. A steer for the engineer stays until its item is open, and a steer to a team lead that does not run
 * stays until the orchestrator is told. A steer that the gate denies is dropped.
 */
async function take(tx: Transaction, d: LeadSteerDeps): Promise<Taken | undefined> {
	const box = await tx.doc(LeadSteers);
	const waiting = await waitingLeadsIn(tx);
	const pending = Object.entries(box.pending);
	const childId = pending.find(([, steer]) => d.route.turnRunning?.(steer.childId) !== true)?.[1].childId;
	if (childId === undefined) return undefined;
	const allowed: BoardSteer[] = [];
	const decided: string[] = [];
	for (const [key, stored] of pending) {
		if (stored.childId !== childId) continue;
		const steer = { ...stored };
		const decision = isFixedLine(steer) ? boardSteerGate(steer, d.state(), holdingReading(waiting[childId]), d.policy()) : undefined;
		if (decision?.verdict === "ASK") return { ask: { key, steer, decision } };
		if (decision?.verdict === "ALLOW" && !d.running(childId)) return { drop: { key, steer } };
		if (decision?.verdict === "ALLOW") allowed.push(steer);
		decided.push(key);
	}
	for (const key of decided) delete box.pending[key];
	const [first, ...rest] = allowed;
	return first === undefined ? {} : { send: joinedSteer([first, ...rest]) };
}

/** Sends the pending steers, one lead at a time. `posted` follows a commit that kept a steer, or the end of a run of a lead; `start` sends what an earlier host left. */
export function leadSteers(d: LeadSteerDeps & { setTimer(run: () => unknown, ms: number): unknown }) {
	let harness: Harness | undefined;
	let queue = Promise.resolve();

	const forget = (key: string) => harness!.commit(async (tx) => void delete (await tx.doc(LeadSteers)).pending[key], BACKGROUND_CONTEXT);
	// A refused or failed send is not tried again: the post stays on the board. A lead that ended meanwhile counts as not running.
	const send = async (steer: BoardSteer) => {
		let answer: "queued" | "refused" | undefined;
		try {
			answer = await sendLeadSteer(steer, d.route);
		} catch (error) {
			console.error(`The board steer of team lead ${steer.childId} was not sent:`, error);
		}
		if (answer !== "queued" && !d.running(steer.childId)) await d.dropped(steer);
	};
	const drain = async () => {
		for (;;) {
			const taken = await harness!.commit((tx) => take(tx, d), BACKGROUND_CONTEXT);
			if (taken === undefined) return;
			if (taken.ask !== undefined) {
				const { key, steer, decision } = taken.ask;
				// The item is open before its send, so a failed send loses nothing.
				await d.ask(decision, steer).catch((error: unknown) => console.error(`The engineer was not told of the held steer of team lead ${steer.childId}:`, error));
				await forget(key);
			}
			if (taken.drop !== undefined) {
				// A failed message ends this drain and keeps the steer, so a later one tries again.
				await d.dropped(taken.drop.steer);
				await forget(taken.drop.key);
			}
			if (taken.send !== undefined) await send(taken.send);
		}
	};
	let scheduled = false;
	const posted = () => {
		if (scheduled) return;
		scheduled = true;
		d.setTimer(() => {
			scheduled = false;
			queue = queue.then(drain).catch((error: unknown) => console.error("The board steers were not sent:", error));
		}, 0);
	};

	return {
		posted,
		async start(opened: Harness): Promise<void> {
			harness = opened;
			const box = await opened.snapshot(LeadSteers, BACKGROUND_CONTEXT);
			if (Object.keys(box?.pending ?? {}).length > 0) posted();
		},
	};
}
