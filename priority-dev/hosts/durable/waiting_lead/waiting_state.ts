// The waiting state of each team lead, kept in the store: its newest Reading, a read in progress, and the end of the hold.
// It also keeps the whole ChildReading of the newest stop and how its reading ended, so that a later host run has them again.
// Each steer and each stop goes through here, so here a held wake is marked as reached and closed.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { State } from "../../../core/policy_execution/evaluate.ts";
import type { ProviderFailureKind } from "../coding_harness/coding_harness.ts";
import { noteHostRecord } from "../conversation_host/host_input.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import { type ChildReading, noJudgement } from "../stop_delivery/child_reading.ts";
import { quoteCutOffReading } from "../stop_delivery/team_lead_data_quote.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { closeReachedWakes, markWakesReached, openWakesOf } from "./held_steer.ts";

/** The newest Reading of a lead as the policy reads it. Null: the lead never stopped, or a steer reached it since its stop. */
export type NewestReading = State["newest"];

/** How the reading of the newest stop of a lead stands, as the page shows it. `provider`: the model provider ended the turn, so there was no answer to read. */
export type ReadState = { state: "reading" } | { state: "read" } | { state: "not read"; cause: string; provider?: ProviderFailureKind };

/** How one reading ended. */
export type ReadOutcome = { child: ChildReading } | { cause: string; provider?: ProviderFailureKind };

/**
 * `stop` counts the stops of the lead, so a late read or a late steer of an older stop changes nothing. `reading`: `newest` is not yet that of the
 * newest stop. `read` stands apart, because a steer ends `reading` while the read still runs. `child` is absent while a read runs, and after a read that did not finish.
 * `stops` holds how the reading of each stop stands, by its leaf, also of the older ones.
 */
type WaitingLead = { leafId?: string; stoppedAt?: number; stop: number; reading: boolean; read?: ReadState; newest: NewestReading; child?: ChildReading; stops?: Record<string, ReadState> };

/** The leaf and the time of the newest stop of a lead, saved before its reading. */
export type SavedStop = { leafId?: string; at?: number };

const CUT_OFF = "The host restarted during the reading.";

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

/** How the reading of each stop stands, by childId and then by the leaf of the stop. */
export async function stopReadStatesOf(harness: Harness): Promise<Record<string, Readonly<Record<string, ReadState>>>> {
	const state = await harness.snapshot(WaitingLeads, BACKGROUND_CONTEXT);
	return Object.fromEntries(Object.entries(state?.leads ?? {}).map(([childId, lead]) => [childId, lead.stops ?? {}]));
}

/**
 * Tell the orchestrator of each reading that a restart cut off, after `start`. Durable keeps the first record of a request id, so each
 * later start adds nothing.
 */
export async function reportCutOffReadings(harness: Harness, orchestratorId: string, now: () => number, leadOwner?: (childId: string) => string | undefined): Promise<void> {
	for (const [childId, stops] of Object.entries(await stopReadStatesOf(harness))) {
		for (const [leafId, read] of Object.entries(stops)) {
			if (read.state !== "not read" || read.cause !== CUT_OFF) continue;
			await noteHostRecord(harness, leadOwner?.(childId) ?? orchestratorId, `child.reading.cut:${childId}:${leafId}`, { text: quoteCutOffReading(childId, leafId, CUT_OFF), at: now() });
		}
	}
}

/** The Reading of a stop whose read failed, or was lost with its host. */
const failedReading = (at: number): NewestReading => ({
	reading: { n: 1, sessionId: "", at: new Date(at).toISOString(), repo: "", program: "", brief: "no-digest", state: "failed", ms: 0 },
	readingHash: "",
});

/** An abstention is a failed read, though `priority read` gave a Reading. */
function readStateOf(outcome: ReadOutcome): ReadState {
	if (!("child" in outcome)) return { state: "not read", ...outcome };
	const cause = noJudgement(outcome.child.reading);
	return cause === undefined ? { state: "read" } : { state: "not read", cause };
}

/** Record the read of a new stop, and close each held wake of the lead that a steer reached before it. */
async function beginStop(tx: Transaction, childId: string, leafId: string, wakes: { items: Awaited<ReturnType<typeof openWakesOf>>; now: number }): Promise<number> {
	await closeReachedWakes(tx, childId, wakes.items, wakes.now);
	const { leads } = await tx.doc(WaitingLeads);
	leads[childId] ??= { stop: 0, reading: false, newest: null };
	// Read it again: only the value of the document records a change.
	const lead = leads[childId]!;
	lead.reading = true;
	lead.stoppedAt = wakes.now;
	// The id of a stop whose leaf could not be read names no entry of the session file.
	if (!leafId.startsWith("unread:")) lead.leafId = leafId;
	lead.read = { state: "reading" };
	lead.stops ??= {};
	lead.stops[leafId] = { state: "reading" };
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

/** No reading of an earlier host still runs. */
function cutOff(stops: Record<string, ReadState>): void {
	for (const [leafId, read] of Object.entries(stops)) if (read.state === "reading") stops[leafId] = { state: "not read", cause: CUT_OFF };
}

/** A read that an earlier host did not finish counts as failed, and each stored ChildReading and read state goes into `memory`. */
function restoreLeads(leads: Record<string, WaitingLead>, memory: RestoredReadings, now: number): void {
	for (const [childId, lead] of Object.entries(leads)) {
		// Copies: the document must not be reachable after the commit.
		cutOff(lead.stops ?? {});
		if (lead.child !== undefined) memory.newest.set(childId, JSON.parse(JSON.stringify(lead.child)));
		if (lead.reading || lead.read?.state === "reading") lead.read = { state: "not read", cause: CUT_OFF };
		if (lead.read !== undefined) memory.reading.set(childId, { ...lead.read });
		if (!lead.reading) continue;
		lead.reading = false;
		lead.newest = failedReading(now);
	}
}

/** What a host takes over from an earlier run: the newest ChildReading of each lead, and how its reading stands. */
type RestoredReadings = { newest: Map<string, ChildReading>; reading: Map<string, ReadState> };

export function waitingState(d: { harness(): Harness; route: Pick<TeamLeadRoute, "steer">; now(): number; redact(text: string): string }) {
	const change = <T>(run: (leads: Record<string, WaitingLead>) => T) =>
		d.harness().commit(async (tx) => run((await tx.doc(WaitingLeads)).leads), BACKGROUND_CONTEXT);

	return {
		/** Record the read of a new stop as in progress, and answer the number of the stop. */
		async begin(childId: string, leafId: string): Promise<number> {
			const wakes = { items: await openWakesOf(d.harness(), childId), now: d.now() };
			return d.harness().commit((tx) => beginStop(tx, childId, leafId, wakes), BACKGROUND_CONTEXT);
		},
		/** The newest stop of each lead that stopped. */
		async savedStops(): Promise<Record<string, SavedStop>> {
			const state = await d.harness().snapshot(WaitingLeads, BACKGROUND_CONTEXT);
			return Object.fromEntries(Object.entries(state?.leads ?? {}).map(([childId, { leafId, stoppedAt }]) => [childId, { leafId, at: stoppedAt }]));
		},
		/** Keep how the read of the stop ended, and answer the read state. Undefined: the lead stopped again, so only the state of this stop changed. */
		async settle({ childId, stop, leafId }: { childId: string; stop: number; leafId: string }, outcome: ReadOutcome): Promise<ReadState | undefined> {
			// The store takes JSON only, and a Reading holds fields that are undefined. No secret value goes into the store.
			const child: ChildReading | undefined = "child" in outcome ? redactStrings(d.redact, JSON.parse(JSON.stringify(outcome.child))) : undefined;
			const read = redactStrings(d.redact, readStateOf(outcome));
			const newest = child === undefined ? failedReading(d.now()) : { reading: child.reading, readingHash: child.readingHash };
			return change((leads) => {
				const lead = leads[childId];
				if (lead === undefined) return undefined;
				lead.stops ??= {};
				lead.stops[leafId] = { ...read };
				if (lead.stop !== stop) return undefined;
				lead.read = { ...read };
				if (child !== undefined) lead.child = child;
				// A steer that reached the lead during the read ends the hold, but the Reading of the stop stays.
				if (!lead.reading) return read;
				lead.reading = false;
				lead.newest = newest;
				return read;
			});
		},
		/** The route's steer. A steer that reaches the lead ends the hold of the stop before it, and the next stop closes its held wakes. */
		async steer(childId: string, text: string): Promise<"queued" | "refused"> {
			const before = (await d.harness().snapshot(WaitingLeads, BACKGROUND_CONTEXT))?.leads[childId]?.stop;
			const wakes = (await openWakesOf(d.harness(), childId)).map((item) => item.actionHash);
			const answer = await d.route.steer(childId, text);
			if (answer === "queued" && before !== undefined) await d.harness().commit((tx) => steerArrived(tx, childId, before, wakes), BACKGROUND_CONTEXT);
			return answer;
		},
		/** At the start of a host, restore what an earlier host left of each lead. */
		async start(memory: RestoredReadings): Promise<void> {
			await change((leads) => restoreLeads(leads, memory, d.now()));
		},
	};
}
