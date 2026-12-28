import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { Policy } from "../../../../core/policy_execution/priority_policy.ts";
import { boardSteerGate, type GateDecision, type OrchestratorState } from "../../steer_gate/steer_gate.ts";
import type { TeamLeadRoute } from "../../stop_delivery/team_lead_route.ts";
import { waitingLeadsIn } from "../../waiting_lead/waiting_state.ts";
import { type BoardSteer, boardSteerOf, isFixedLine, sendLeadSteer } from "./send_lead_steer.ts";

/** At most this many steers of one team lead in one hour. */
const HOUR_CAP = 10;
const HOUR_MS = 3_600_000;

/**
 * The steers that are not yet decided, one for each (lead, thread, last message id), and the send times of each lead in
 * the last hour. It is apart from the outbox of the orchestrator, so the end of an orchestrator wake loses no steer.
 */
const LeadSteers = defineDoc<{ pending: Record<string, BoardSteer>; sent: Record<string, number[]> }>({
	kind: "priority.board_lead_steers",
	version: 1,
	scope: "session",
	initial: () => ({ pending: {}, sent: {} }),
	checkpointWhen: () => false,
});

/** Keep the steer of each named lead, in the commit of the post. */
export async function keepLeadSteers(tx: Transaction, childIds: string[], threadId: string, messageId: string): Promise<void> {
	const box = await tx.doc(LeadSteers);
	for (const childId of childIds) box.pending[`${childId} ${threadId} ${messageId}`] = boardSteerOf(childId, threadId, messageId);
}

export type LeadSteerDeps = {
	route: Pick<TeamLeadRoute, "steer">;
	/** The known team leads, read at each decision. */
	state(): OrchestratorState;
	/** The policy of this moment. Undefined: PRIORITY_POLICY. */
	policy(): Policy | undefined;
	/** Opens the attention item of a steer that the gate keeps for the engineer. */
	ask(decision: GateDecision, steer: BoardSteer): Promise<void>;
};

/** The Reading that may hold a steer of a lead. One that is not there yet holds nothing. */
const holdingReading = (lead: Awaited<ReturnType<typeof waitingLeadsIn>>[string] | undefined) => (lead === undefined || lead.reading ? null : lead.newest);

type Taken = { send?: BoardSteer; ask?: { key: string; steer: BoardSteer; decision: GateDecision } };

/**
 * Take the oldest pending steer, and answer what to do with it. A reading that is not there yet holds nothing. A steer to send leaves
 * the store before the send, so a kill cannot send it twice. A steer for the engineer stays until its item is open.
 * A steer that the gate denies, or that is over the hour cap, is dropped.
 */
async function take(tx: Transaction, d: LeadSteerDeps, now: number): Promise<Taken | undefined> {
	const box = await tx.doc(LeadSteers);
	const waiting = await waitingLeadsIn(tx);
	const key = Object.keys(box.pending)[0];
	if (key === undefined) return undefined;
	const steer = { ...box.pending[key]! };
	const decision = isFixedLine(steer) ? boardSteerGate(steer, d.state(), holdingReading(waiting[steer.childId]), d.policy()) : undefined;
	if (decision?.verdict === "ASK") return { ask: { key, steer, decision } };
	delete box.pending[key];
	if (decision?.verdict !== "ALLOW") return {};
	const recent = (box.sent[steer.childId] ?? []).filter((at) => now - at < HOUR_MS);
	if (recent.length >= HOUR_CAP) return {};
	box.sent[steer.childId] = [...recent, now];
	return { send: steer };
}

/** Sends the pending steers, one at a time. `posted` follows a commit that kept a steer; `start` sends what an earlier host left. */
export function leadSteers(d: LeadSteerDeps & { now(): number; setTimer(run: () => unknown, ms: number): unknown }) {
	let harness: Harness | undefined;
	let queue = Promise.resolve();

	const drain = async () => {
		for (;;) {
			const taken = await harness!.commit((tx) => take(tx, d, d.now()), BACKGROUND_CONTEXT);
			if (taken === undefined) return;
			if (taken.ask !== undefined) {
				const { key, steer, decision } = taken.ask;
				// The item is open before its send, so a failed send loses nothing.
				await d.ask(decision, steer).catch((error: unknown) => console.error(`The engineer was not told of the held steer of team lead ${steer.childId}:`, error));
				await harness!.commit(async (tx) => void delete (await tx.doc(LeadSteers)).pending[key], BACKGROUND_CONTEXT);
			}
			if (taken.send === undefined) continue;
			// A refused or failed send is not tried again: the post stays on the board.
			try {
				await sendLeadSteer(taken.send, d.route);
			} catch (error) {
				console.error(`The board steer of team lead ${taken.send.childId} was not sent:`, error);
			}
		}
	};
	const posted = () => {
		d.setTimer(() => {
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
