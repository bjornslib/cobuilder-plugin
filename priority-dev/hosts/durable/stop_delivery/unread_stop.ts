// A stop whose session cannot be read still reaches the orchestrator: one input with the cause, and the page shows the stop as not read.
import { randomUUID } from "node:crypto";
import type { Harness } from "@earendil-works/pi-durable";
import { checkReport } from "../done_check/stop_check.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { keepMissingStop } from "../lead_threads/missing_stop.ts";
import type { Memory } from "../team_lead_oversight/team_lead_memory.ts";
import type { waitingState } from "../waiting_lead/waiting_state.ts";
import { type JobRows, quoteUnreadSession } from "./team_lead_data_quote.ts";

export const causeOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type UnreadStopDeps = {
	harness: Harness;
	orchestratorId: string;
	leadOwner?(childId: string): string | undefined;
	memory: Memory;
	waiting: Pick<ReturnType<typeof waitingState>, "begin" | "settle">;
	now(): number;
	redact(text: string): string;
};

/** Resolve the owning orchestrator conversation id for `childId`. */
export const leadOrchestratorId = (d: Pick<UnreadStopDeps, "orchestratorId" | "leadOwner" | "memory">, childId: string): string =>
	d.leadOwner?.(childId) ?? d.memory.started.get(childId)?.orchestratorId ?? d.orchestratorId;

/** The goal and the check of the job of a team lead, as the orchestrator may see them. A check of another stop than `leafId` counts as not run. */
export function jobOf({ memory, redact }: Pick<UnreadStopDeps, "memory" | "redact">, childId: string, leafId: string): JobRows {
	const goal = memory.goals.get(childId);
	const check = checkReport(memory.checks.get(childId), leafId);
	return {
		...(goal === undefined ? {} : { goal: redact(goal) }),
		...(check === undefined ? {} : { check: { state: check.state, changed: check.changed.map(redact) } }),
	};
}

/** `leafId` is absent when the leaf could not be read. `stop` is the number of a stop whose reading has begun. */
export type UnreadStop = { childId: string; cause: string; leafId?: string; stop?: number };

/** A lead that the host holds no transcript ref for has no row on the page, so it gets no waiting state. */
async function showAsUnread(d: UnreadStopDeps, { childId, cause, stop }: UnreadStop, leafId: string): Promise<void> {
	if (!d.memory.refs.has(childId)) return;
	d.memory.newest.delete(childId);
	const state = await d.waiting.settle({ childId, leafId, stop: stop ?? (await d.waiting.begin(childId, leafId)) }, { cause });
	if (state === undefined) return;
	d.memory.reading.set(childId, state);
	const lead = d.memory.started.get(childId);
	if (lead !== undefined) lead.lastStopAt = d.now();
}

/** The request id of the input of a stop whose session could not be read. */
export const unreadRequestId = (childId: string, leafId: string) => `stop.unread:${childId}:${leafId}`;

export async function deliverUnreadStop(d: UnreadStopDeps, stop: UnreadStop): Promise<void> {
	const leafId = stop.leafId ?? `unread:${randomUUID()}`;
	await showAsUnread(d, stop, leafId);
	if (d.memory.refs.has(stop.childId)) {
		await keepMissingStop(d.harness, stop.childId, leafId, { text: "(The session of this stop could not be read.)", time: d.now(), cause: d.redact(stop.cause) });
	}
	await admitHostInput(d.harness, leadOrchestratorId(d, stop.childId), quoteUnreadSession(stop.childId, d.redact(stop.cause), jobOf(d, stop.childId, leafId)), unreadRequestId(stop.childId, leafId));
}
