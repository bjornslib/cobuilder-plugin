import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { copyJson } from "@earendil-works/chord/json";
import { type ConversationId, defineDoc, type Harness } from "@earendil-works/pi-durable";
import type { BoardArgs, BridgeResult, PendingOutcome, SeatCallState } from "../board_family_contract.ts";

export const NOT_RUN = "not run: the host restarted";
export const UNKNOWN = "outcome unknown: the host restarted during the call";

type SeatCall = { requestId: string; leadId: string; args: BoardArgs; state: SeatCallState; result?: BridgeResult };

/** The calls by request id, and the pending outcomes by lead id. One document, so the restart write is one store write. */
const SeatCallDoc = defineDoc<{ calls: Record<string, SeatCall>; outcomes: Record<string, PendingOutcome[]> }>({
	kind: "board.seat-calls",
	version: 1,
	scope: "session",
	initial: () => ({ calls: {}, outcomes: {} }),
	checkpointWhen: () => false,
});

const strictJson = <T>(value: T) => copyJson(value, { omitUndefinedProperties: true }) as T;

export type SeatCallStore = ReturnType<typeof seatCallStore>;

export function seatCallStore(harness: Harness) {
	const read = () => harness.snapshot(SeatCallDoc, BACKGROUND_CONTEXT);

	/** Move a call from `from` to the state of `change`. False when the call left `from` first. */
	const move = (requestId: string, from: SeatCallState, change: Pick<SeatCall, "state" | "result">) =>
		harness.commit(async (tx) => {
			const call = (await tx.doc(SeatCallDoc)).calls[requestId];
			if (call?.state !== from) return false;
			Object.assign(call, strictJson(change));
			return true;
		}, BACKGROUND_CONTEXT);

	return {
		add: (leadId: string, requestId: string, args: BoardArgs) =>
			harness.commit(async (tx) => {
				(await tx.doc(SeatCallDoc)).calls[requestId] = strictJson<SeatCall>({ requestId, leadId, args, state: "queued" });
			}, BACKGROUND_CONTEXT),
		start: (requestId: string) => move(requestId, "queued", { state: "in-flight" }),
		finish: (requestId: string, result: BridgeResult) => move(requestId, "in-flight", { state: "done", result }),
		/** A call whose budget ended while it was queued never runs. */
		expire: (requestId: string) => move(requestId, "queued", { state: "unknown" }),
		calls: async () => Object.values((await read())?.calls ?? {}).map(({ requestId, leadId, state }) => ({ requestId, leadId, state })),
		pendingOutcomes: async (leadId: string): Promise<PendingOutcome[]> => [...((await read())?.outcomes[leadId] ?? [])],
		outcomesByLead: async () => Object.entries((await read())?.outcomes ?? {}),
		/** One store write sets one delivery mark on the named outcomes of a lead. */
		markOutcomes: (leadId: string, requestIds: string[], mark: "lead_reported" | "orchestrator_notified") =>
			harness.commit(async (tx) => {
				for (const outcome of (await tx.doc(SeatCallDoc)).outcomes[leadId] ?? []) {
					if (requestIds.includes(outcome.request_id)) outcome[mark] = true;
				}
			}, BACKGROUND_CONTEXT),

		/** Each `queued` or `in-flight` call of an earlier host becomes `unknown`, with one pending outcome. */
		restartWrite: () =>
			harness.commit(async (tx) => {
				const doc = await tx.doc(SeatCallDoc);
				for (const call of Object.values(doc.calls)) {
					if (call.state !== "queued" && call.state !== "in-flight") continue;
					const outcome = strictJson<PendingOutcome>({
						request_id: call.requestId,
						action: call.args.action ?? "help",
						thread_id: call.args.thread_id,
						outcome: call.state === "queued" ? NOT_RUN : UNKNOWN,
						lead_reported: false,
						orchestrator_notified: false,
					});
					// Two statements: the value of `??=` is the plain array, not the stored draft.
					doc.outcomes[call.leadId] ??= [];
					doc.outcomes[call.leadId]!.push(outcome);
					call.state = "unknown";
				}
			}, BACKGROUND_CONTEXT),
	};
}

/**
 * Cancel the turns an earlier host left open. Durable runs an open turn again once scheduling starts,
 * so every task gets its abort mark first, while scheduling is still paused.
 */
export async function cancelOpenTurns(harness: Harness, conversationIds: ConversationId[]): Promise<void> {
	const { tasks } = await harness.inspect(BACKGROUND_CONTEXT);
	const open = tasks.filter(({ record }) => conversationIds.some((id) => id === record.conversationId));
	for (const { record } of open) await harness.abortTask(record.id, BACKGROUND_CONTEXT);
	for (const id of new Set(open.map(({ record }) => record.conversationId!))) {
		const conversation = await harness.conversation(id, BACKGROUND_CONTEXT);
		// Withdraws the queued inputs too, and waits until the abort handlers ran.
		await conversation!.abort(BACKGROUND_CONTEXT);
	}
}
