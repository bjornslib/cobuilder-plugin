import type { BoardArgs, BridgeResult, KillHook } from "../board_family_contract.ts";
import { withinBudget } from "../board_calls.ts";
import type { SeatCallStore } from "./seat_call_store.ts";

const OVER_BUDGET: BridgeResult = { v: 1, ok: false, reason: "outcome unknown: the call did not end within the budget" };

type QueueOptions = { store: SeatCallStore; budgetMs: number; at: KillHook | undefined };

export type SeatCallQueue = ReturnType<typeof seatCallQueue>;

/** One seat job at a time per lead, the call states around each board call, and the answer budget. */
export function seatCallQueue({ store, budgetMs, at }: QueueOptions) {
	const tails = new Map<string, Promise<unknown>>();
	const running = new Set<string>();

	/** Run `job` after every earlier job of this seat, whether it passed or threw. */
	function serial<T>(leadId: string, job: () => Promise<T>): Promise<T> {
		const next = (tails.get(leadId) ?? Promise.resolve()).then(job);
		tails.set(leadId, next.catch(() => {}));
		return next;
	}

	async function call(leadId: string, requestId: string, args: BoardArgs, run: () => Promise<BridgeResult>): Promise<BridgeResult> {
		// Stored now, not after the call ahead; the place in the seat's queue is taken in the same tick.
		const queued = store.add(leadId, requestId, args).then(() => at?.("queued", requestId));
		const turn = serial(leadId, async () => {
			await queued;
			if (!(await store.start(requestId))) return OVER_BUDGET;
			running.add(requestId);
			try {
				const result = await run();
				await at?.("after-commit", requestId);
				await store.finish(requestId, result);
				return result;
			} finally {
				running.delete(requestId);
			}
		});
		const answer = await withinBudget(turn, budgetMs);
		if (answer !== undefined) return answer;
		await store.expire(requestId);
		return OVER_BUDGET;
	}

	return {
		call,
		/** The bridge model is about to make the board tool call of this input. */
		beforeCommit: (requestId: string) => (running.has(requestId) ? at?.("before-commit", requestId) : undefined),
	};
}
