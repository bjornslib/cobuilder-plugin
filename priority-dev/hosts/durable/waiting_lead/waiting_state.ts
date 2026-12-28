// The waiting state of each team lead, kept in the store: its newest Reading, a read in progress, and the end of the hold.
// It also keeps the whole ChildReading of the newest stop, so that a later host run has it again.
// Each steer and each stop goes through here, so here a held wake is marked as reached and closed.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { State } from "../../../core/policy_execution/evaluate.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { ChildReading } from "../stop_delivery/child_reading.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { closeReachedWakes, markWakesReached, openWakesOf } from "./held_steer.ts";

/** The newest Reading of a lead as the policy reads it. Null: the lead never stopped, or a steer reached it since its stop. */
export type NewestReading = State["newest"];

/** `stop` counts the stops of the lead, so a late read or a late steer of an older stop changes nothing. `child` is absent while a read runs, and after a read that did not finish. */
type WaitingLead = { stop: number; reading: boolean; newest: NewestReading; child?: ChildReading };

const WaitingLeads = defineDoc<{ leads: Record<string, WaitingLead> }>({
	kind: "priority.waiting_leads",
	version: 1,
	scope: "session",
	initial: () => ({ leads: {} }),
	checkpointWhen: () => false,
});

/** The state of each lead that stopped, inside a commit of the caller. */
export async function waitingLeadsIn(tx: Transaction): Promise<Readonly<Record<string, Readonly<WaitingLead>>>> {
	return (await tx.doc(WaitingLeads)).leads;
}

/** The newest Reading of each lead that stopped, read outside a commit. */
export async function newestReadingsOf(harness: Harness): Promise<{ childId: string; newest: NewestReading }[]> {
	const state = await harness.snapshot(WaitingLeads, BACKGROUND_CONTEXT);
	return Object.entries(state?.leads ?? {}).map(([childId, lead]) => ({ childId, newest: lead.newest }));
}

/** The Reading of a stop whose read failed, or was lost with its host. */
const failedReading = (at: number): NewestReading => ({
	reading: { n: 1, sessionId: "", at: new Date(at).toISOString(), repo: "", program: "", brief: "no-digest", state: "failed", ms: 0 },
	readingHash: "",
});

/** Record the read of a new stop, and close each held wake of the lead that a steer reached before it. */
async function beginStop(tx: Transaction, childId: string): Promise<number> {
	await closeReachedWakes(tx, childId);
	const { leads } = await tx.doc(WaitingLeads);
	leads[childId] ??= { stop: 0, reading: false, newest: null };
	// Read it again: only the value of the document records a change.
	const lead = leads[childId]!;
	lead.reading = true;
	delete lead.child;
	return ++lead.stop;
}

/** A steer reached the lead: `wakes`, open before its send, are reached, and the hold of the stop `before` it ends. */
async function steerArrived(tx: Transaction, childId: string, before: number, wakes: string[]): Promise<void> {
	await markWakesReached(tx, wakes);
	const lead = (await tx.doc(WaitingLeads)).leads[childId]!;
	if (lead.stop !== before) return;
	lead.reading = false;
	lead.newest = null;
}

/** A read that an earlier host did not finish counts as failed, and each stored ChildReading goes into `restored`. */
function restoreLeads(leads: Record<string, WaitingLead>, restored: Map<string, ChildReading>, now: number): void {
	for (const [childId, lead] of Object.entries(leads)) {
		// A copy: the document must not be reachable after the commit.
		if (lead.child !== undefined) restored.set(childId, JSON.parse(JSON.stringify(lead.child)));
		if (!lead.reading) continue;
		lead.reading = false;
		lead.newest = failedReading(now);
	}
}

export function waitingState(d: { harness(): Harness; route: Pick<TeamLeadRoute, "steer">; now(): number; redact(text: string): string }) {
	const change = <T>(run: (leads: Record<string, WaitingLead>) => T) =>
		d.harness().commit(async (tx) => run((await tx.doc(WaitingLeads)).leads), BACKGROUND_CONTEXT);

	const settle = (childId: string, stop: number, newest: NewestReading, child?: ChildReading) =>
		change((leads) => {
			const lead = leads[childId];
			if (lead?.stop !== stop) return;
			// A steer that reached the lead during the read ends the hold, but the Reading of the stop stays.
			if (child !== undefined) lead.child = child;
			if (!lead.reading) return;
			lead.reading = false;
			lead.newest = newest;
		});

	return {
		/** Record the read in progress, run it, and keep its Reading, or a failed one when it throws. */
		async read(childId: string, run: () => Promise<ChildReading>): Promise<ChildReading> {
			const stop = await d.harness().commit((tx) => beginStop(tx, childId), BACKGROUND_CONTEXT);
			let read: ChildReading;
			try {
				read = await run();
			} catch (error) {
				await settle(childId, stop, failedReading(d.now()));
				throw error;
			}
			// The store takes JSON only, and a Reading holds fields that are undefined. No secret value goes into the store.
			const child: ChildReading = redactStrings(d.redact, JSON.parse(JSON.stringify(read)));
			await settle(childId, stop, { reading: child.reading, readingHash: child.readingHash }, child);
			return read;
		},
		/** The route's steer. A steer that reaches the lead ends the hold of the stop before it, and the next stop closes its held wakes. */
		async steer(childId: string, text: string): Promise<"queued" | "refused"> {
			const before = (await d.harness().snapshot(WaitingLeads, BACKGROUND_CONTEXT))?.leads[childId]?.stop;
			const wakes = await openWakesOf(d.harness(), childId);
			const answer = await d.route.steer(childId, text);
			if (answer === "queued" && before !== undefined) await d.harness().commit((tx) => steerArrived(tx, childId, before, wakes), BACKGROUND_CONTEXT);
			return answer;
		},
		/** At the start of a host, restore what an earlier host left of each lead. */
		async start(restored: Map<string, ChildReading>): Promise<void> {
			await change((leads) => restoreLeads(leads, restored, d.now()));
		},
	};
}
