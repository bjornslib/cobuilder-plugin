// One seat job at a time per team lead, the call states around each board call, and the answer budget.
import type { BoardArgs, BridgeResult } from "../team_lead_board_contract.ts";
import type { SeatCallStore } from "./seat_call_store.ts";

const OVER_BUDGET: BridgeResult = { v: 1, ok: false, reason: "outcome unknown: the call did not end within the budget" };
const FAILED: BridgeResult = { v: 1, ok: false, reason: "the board call failed" };

/** The settled value of `work`, or undefined when the budget ends first. */
async function withinBudget<T>(work: Promise<T>, budgetMs: number): Promise<T | undefined> {
	const budget = Promise.withResolvers<undefined>();
	const timer = setTimeout(() => budget.resolve(undefined), budgetMs);
	try {
		return await Promise.race([work, budget.promise]);
	} finally {
		clearTimeout(timer);
	}
}

export function seatCallQueue(store: SeatCallStore, budgetMs: number) {
	const tails = new Map<string, Promise<unknown>>();

	/** Run `job` after every earlier job of this seat, whether it passed or threw. */
	function serial<T>(childId: string, job: () => Promise<T>): Promise<T> {
		const next = (tails.get(childId) ?? Promise.resolve()).then(job);
		tails.set(childId, next.catch(() => {}));
		return next;
	}

	/** The budget counts from now. A call that runs when it ends still ends, and its result is stored. */
	async function call(childId: string, requestId: string, args: BoardArgs, run: () => Promise<BridgeResult>): Promise<BridgeResult> {
		// Stored now, not after the job ahead; the place in the seat's queue is taken in the same tick.
		const queued = store.add(childId, requestId, args);
		// The turn awaits `queued` only after the job ahead.
		queued.catch(() => {});
		const turn = serial(childId, async () => {
			await queued;
			if (!(await store.start(requestId))) return OVER_BUDGET;
			let result: BridgeResult;
			try {
				result = await run();
			} catch (error) {
				// The call ended while the host is up, so a later restart must not report it.
				await store.finish(requestId, FAILED);
				throw error;
			}
			await store.finish(requestId, result);
			return result;
		});
		const answer = await withinBudget(turn, budgetMs);
		if (answer !== undefined) return answer;
		await store.expire(requestId);
		return OVER_BUDGET;
	}

	return { serial, call };
}
