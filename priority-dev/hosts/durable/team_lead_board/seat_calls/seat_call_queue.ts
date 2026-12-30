// One seat job at a time per team lead, the call states around each board call, and the answer budget.
import type { BoardArgs, BridgeResult } from "../team_lead_board_contract.ts";
import type { SeatCallStore } from "./seat_call_store.ts";

const OVER_BUDGET: BridgeResult = { v: 1, ok: false, reason: "outcome unknown: the call did not end within the budget" };
const SEAT_BUSY: BridgeResult = { v: 1, ok: false, reason: "not run: an earlier call of yours still holds your seat. Make the call again later." };
/** The wait for the seat ends after this many call budgets. */
const SEAT_WAIT_BUDGETS = 5;
class SeatBusy extends Error {}
const FAILED: BridgeResult = { v: 1, ok: false, reason: "the board call failed" };

/** Stops the time budget of a call while `free` is pending, and starts the whole budget again when it settles. */
export type SeatWait = (free: Promise<unknown>) => Promise<void>;

/**
 * The settled value of the work that `begin` starts, or undefined when its budget ends first. The work calls `waits` before its turn
 * in the seat: a turn of an earlier call that overran can still hold the seat, and that wait is queue time.
 */
async function withinBudget<T>(budgetMs: number, begin: (waits: SeatWait) => Promise<T>): Promise<T | undefined> {
	const budget = Promise.withResolvers<undefined>();
	const start = () => setTimeout(() => budget.resolve(undefined), budgetMs);
	let timer = start();
	let ended = false;
	let waited = false;
	const waits: SeatWait = async (free) => {
		// Only the first turn of a call can find the turn of an earlier call.
		if (waited || ended) return;
		waited = true;
		clearTimeout(timer);
		const limit = Promise.withResolvers<never>();
		const waitTimer = setTimeout(() => limit.reject(new SeatBusy()), budgetMs * SEAT_WAIT_BUDGETS);
		try {
			// Past the limit the call throws here, before it submits anything.
			await Promise.race([free, limit.promise]);
		} finally {
			clearTimeout(waitTimer);
		}
		timer = start();
	};
	const work = begin(waits);
	// A failure after the budget has no caller left.
	work.catch(() => {});
	try {
		return await Promise.race([work, budget.promise]);
	} finally {
		ended = true;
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

	/** Make the call, and store how it ended. */
	async function stored(requestId: string, run: () => Promise<BridgeResult>): Promise<BridgeResult> {
		let result: BridgeResult;
		try {
			result = await run();
		} catch (error) {
			if (error instanceof SeatBusy) {
				await store.finish(requestId, SEAT_BUSY);
				return SEAT_BUSY;
			}
			// The call ended while the host is up, so a later restart must not report it.
			await store.finish(requestId, FAILED);
			throw error;
		}
		await store.finish(requestId, result);
		return result;
	}

	/**
	 * The budget counts from the time that the call runs, not from its wait for the queue or the seat. The wait for the seat has a limit of its own. When it ends, the queue
	 * moves on; a call that still runs then ends on its own, and its result is stored.
	 */
	function call(childId: string, requestId: string, args: BoardArgs, run: (waits: SeatWait) => Promise<BridgeResult>): Promise<BridgeResult> {
		// Stored now, not after the job ahead; the place in the seat's queue is taken in the same tick.
		const queued = store.add(childId, requestId, args);
		// The turn awaits `queued` only after the job ahead.
		queued.catch(() => {});
		return serial(childId, async () => {
			await queued;
			await store.start(requestId);
			return (await withinBudget(budgetMs, (waits) => stored(requestId, () => run(waits)))) ?? OVER_BUDGET;
		});
	}

	return { serial, call };
}
