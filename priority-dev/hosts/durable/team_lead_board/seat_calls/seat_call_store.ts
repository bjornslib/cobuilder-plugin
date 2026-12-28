// The stored state of each board call of a team lead, and the pending outcomes of the calls that a restart interrupted.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { copyJson } from "@earendil-works/chord/json";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { BoardArgs, BridgeResult, PendingNotice } from "../team_lead_board_contract.ts";

const NOT_RUN = "not run: the host restarted";
const UNKNOWN = "outcome unknown: the host restarted during the call";

type SeatCall = { childId: string; action: string; threadId?: string; state: "queued" | "in-flight" | "unknown" | "done"; result?: BridgeResult };
type PendingOutcome = PendingNotice & { lead_reported: boolean; orchestrator_notified: boolean };
const noticeOf = ({ lead_reported, orchestrator_notified, ...notice }: PendingOutcome): PendingNotice => notice;

/** The calls by request id, and the pending outcomes by team lead id. One document, so the restart write is one store write. */
const SeatCalls = defineDoc<{ calls: Record<string, SeatCall>; outcomes: Record<string, PendingOutcome[]> }>({
	kind: "priority.team_lead_seat_calls",
	version: 1,
	scope: "session",
	initial: () => ({ calls: {}, outcomes: {} }),
	checkpointWhen: () => false,
});

const strictJson = <T>(value: T) => copyJson(value, { omitUndefinedProperties: true }) as T;

/** The action of the call of a team lead that runs now, when one does. */
export async function inFlightAction(tx: Transaction, childId: string): Promise<string | undefined> {
	return Object.values((await tx.doc(SeatCalls)).calls).find((call) => call.childId === childId && call.state === "in-flight")?.action;
}

export type SeatCallStore = ReturnType<typeof seatCallStore>;

export function seatCallStore(harness: Harness) {
	/** Move a call from `from` to the state of `change`. False when the call left `from` first. */
	const move = (requestId: string, from: SeatCall["state"], change: Pick<SeatCall, "state" | "result">) =>
		harness.commit(async (tx) => {
			const call = (await tx.doc(SeatCalls)).calls[requestId];
			if (call?.state !== from) return false;
			Object.assign(call, strictJson(change));
			return true;
		}, BACKGROUND_CONTEXT);

	const mark = (childId: string, requestIds: string[], flag: "lead_reported" | "orchestrator_notified") =>
		harness.commit(async (tx) => {
			for (const outcome of (await tx.doc(SeatCalls)).outcomes[childId] ?? []) {
				if (requestIds.includes(outcome.request_id)) outcome[flag] = true;
			}
		}, BACKGROUND_CONTEXT);

	return {
		/** Store a call as `queued`. Only what a notice needs is kept of its arguments. */
		add: (childId: string, requestId: string, args: BoardArgs) =>
			harness.commit(async (tx) => {
				const threadId = typeof args["thread_id"] === "string" ? args["thread_id"] : undefined;
				const call: SeatCall = { childId, action: args.action ?? "help", ...(threadId === undefined ? {} : { threadId }), state: "queued" };
				(await tx.doc(SeatCalls)).calls[requestId] = call;
			}, BACKGROUND_CONTEXT),
		/** False when the call must not run. */
		start: (requestId: string) => move(requestId, "queued", { state: "in-flight" }),
		finish: (requestId: string, result: BridgeResult) => move(requestId, "in-flight", { state: "done", result }),
		/** A call whose budget ended while it was queued never runs. */
		expire: (requestId: string) => move(requestId, "queued", { state: "unknown" }),
		/** The notices that a team lead did not get yet. */
		pendingNotices: async (childId: string): Promise<PendingNotice[]> =>
			((await harness.snapshot(SeatCalls, BACKGROUND_CONTEXT))?.outcomes[childId] ?? []).filter((outcome) => !outcome.lead_reported).map(noticeOf),
		markReported: (childId: string, requestIds: string[]) => mark(childId, requestIds, "lead_reported"),
		/** The notices that the orchestrator did not get yet, for each team lead that has one. */
		unnotifiedNotices: async (): Promise<[string, PendingNotice[]][]> =>
			Object.entries((await harness.snapshot(SeatCalls, BACKGROUND_CONTEXT))?.outcomes ?? {}).flatMap(([childId, outcomes]) => {
				const notices = outcomes.filter((outcome) => !outcome.orchestrator_notified).map(noticeOf);
				return notices.length === 0 ? [] : [[childId, notices] as [string, PendingNotice[]]];
			}),
		markNotified: (childId: string, requestIds: string[]) => mark(childId, requestIds, "orchestrator_notified"),
		/** Each `queued` or `in-flight` call of an earlier host becomes `unknown`, with one pending outcome. */
		restartWrite: () =>
			harness.commit(async (tx) => {
				const doc = await tx.doc(SeatCalls);
				for (const [requestId, call] of Object.entries(doc.calls)) {
					if (call.state !== "queued" && call.state !== "in-flight") continue;
					// Two statements: the value of `??=` is the plain array, not the stored draft.
					doc.outcomes[call.childId] ??= [];
					doc.outcomes[call.childId]!.push(
						strictJson<PendingOutcome>({
							request_id: requestId,
							action: call.action,
							thread_id: call.threadId,
							outcome: call.state === "queued" ? NOT_RUN : UNKNOWN,
							lead_reported: false,
							orchestrator_notified: false,
						}),
					);
					call.state = "unknown";
				}
			}, BACKGROUND_CONTEXT),
	};
}
