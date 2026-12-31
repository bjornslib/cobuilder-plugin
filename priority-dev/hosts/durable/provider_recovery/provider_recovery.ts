// The recovery of a team lead whose turn the model provider ended: the host waits, tries again, goes to a fallback model, and at last asks the engineer.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness } from "@earendil-works/pi-durable";
import type { ProviderFailure } from "../coding_harness/coding_harness.ts";
import { recoveryStep } from "./recovery_step.ts";

/** The recovery of one lead. `leafId`: the failed stop that it answers. `model`: the one that failed. `due`: the time of the next try. `next`: the model of that try, when it is another one. */
type Recovery = { leafId: string; model: string; failures: number; tried: string[]; due: number; next?: string };

const Recoveries = defineDoc<{ leads: Record<string, Recovery> }>({
	kind: "priority.provider_recoveries",
	version: 1,
	scope: "session",
	initial: () => ({ leads: {} }),
	checkpointWhen: () => false,
});

export const CONTINUE_TEXT = "The model provider ended your last turn. It was not caused by your work. Continue where you stopped.";

export type RecoveryTimer = (run: () => unknown, ms: number) => () => void;

const defaultTimer: RecoveryTimer = (run, ms) => {
	const timer = setTimeout(run, ms);
	timer.unref();
	return () => clearTimeout(timer);
};

export type ProviderRecoveryDeps = {
	harness(): Harness;
	now(): number;
	/** The model that the lead runs on, or undefined when the host does not know it. */
	modelOf(childId: string): Promise<string | undefined>;
	/** The model of the role, then its fallbacks. Read at each failure, so a change in Settings counts at once. */
	models(): string[];
	turnRunning(childId: string): boolean;
	/** Start the process of the lead when it does not run. */
	restart(childId: string): Promise<unknown>;
	/** Start the lead again on `model`, and keep that model for it. It throws, and changes nothing, when the lead cannot run on it. */
	switchModel(childId: string, model: string): Promise<void>;
	steer(childId: string, text: string): Promise<"queued" | "refused">;
	/** Open the one item of a recovery that ended with no answer. `source` names it. */
	ask(childId: string, source: string, text: string): Promise<void>;
	setTimer?: RecoveryTimer;
};

/** What the host does about one failed turn. `text` says it. `asks`: nothing is left to try, so the engineer gets an item. */
export type RecoveryPlan = { text: string; asks: boolean };

export type ProviderRecovery = {
	/** The provider ended the turn of the stop `leafId`: plan the next step and say it. A repeat of the stop says the same step again. */
	failed(childId: string, leafId: string, failure: ProviderFailure): Promise<RecoveryPlan>;
	/** The lead gave an answer, so its recovery is over. */
	answered(childId: string): Promise<void>;
	/** At the start of a host: go on with each recovery of an earlier host. */
	start(): Promise<void>;
	close(): void;
};

const minutes = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} min`;

function planText(recovery: Recovery | undefined, now: number): RecoveryPlan {
	if (recovery === undefined) return { asks: true, text: "The host has no other model to try, so it asked the engineer." };
	if (recovery.next !== undefined) return { asks: false, text: `The host goes on with the model ${recovery.next}.` };
	return { asks: false, text: `The host tries again on the same model in ${minutes(recovery.due - now)}.` };
}

export function providerRecovery(d: ProviderRecoveryDeps): ProviderRecovery {
	const setTimer = d.setTimer ?? defaultTimer;
	const timers = new Map<string, () => void>();
	let closed = false;

	const stored = async (childId: string) => (await d.harness().snapshot(Recoveries, BACKGROUND_CONTEXT))?.leads[childId];
	const store = (childId: string, recovery: Recovery | undefined) =>
		d.harness().commit(async (tx) => {
			const { leads } = await tx.doc(Recoveries);
			if (recovery === undefined) delete leads[childId];
			else leads[childId] = recovery;
		}, BACKGROUND_CONTEXT);
	const cancel = (childId: string) => {
		timers.get(childId)?.();
		timers.delete(childId);
	};

	const arm = (childId: string, { due, leafId }: Recovery) => {
		cancel(childId);
		if (closed) return;
		const run = () => {
			timers.delete(childId);
			return attempt(childId, leafId).catch((error: unknown) => console.error(`The new try of team lead ${childId} failed:`, error));
		};
		timers.set(childId, setTimer(run, Math.max(0, due - d.now())));
	};

	/** Keep the next step after a failure on `model`. Undefined: nothing is left to try. */
	const plan = async (childId: string, failure: ProviderFailure, at: Pick<Recovery, "leafId" | "model" | "failures" | "tried">): Promise<Recovery | undefined> => {
		const step = recoveryStep({ kind: failure.kind, failures: at.failures, model: at.model, tried: at.tried, models: d.models() });
		if (step.do === "ask") {
			await store(childId, undefined);
			await d.ask(childId, `provider:${childId}:${at.leafId}`, `The model provider keeps failing: ${failure.kind}. ${failure.message}`);
			return undefined;
		}
		const recovery: Recovery = step.do === "wait" ? { ...at, due: d.now() + step.ms } : { ...at, due: d.now(), next: step.model };
		await store(childId, recovery);
		return recovery;
	};

	/** One new try. A lead that already works again, or that stopped again, needs none. */
	const attempt = async (childId: string, leafId: string): Promise<void> => {
		const recovery = await stored(childId);
		if (closed || recovery?.leafId !== leafId || d.turnRunning(childId)) return;
		if (recovery.next === undefined) await d.restart(childId);
		else {
			try {
				await d.switchModel(childId, recovery.next);
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				const after = await plan(childId, { kind: "other", message }, { leafId, model: recovery.model, failures: recovery.failures, tried: [...recovery.tried, recovery.next] });
				if (after !== undefined) arm(childId, after);
				return;
			}
		}
		if ((await d.steer(childId, CONTINUE_TEXT)) === "refused") throw new Error("the team lead took no message");
	};

	return {
		async failed(childId, leafId, failure) {
			const before = await stored(childId);
			if (before?.leafId === leafId) return planText(before, d.now());
			const model = await d.modelOf(childId);
			if (model === undefined) {
				await d.ask(childId, `provider:${childId}:${leafId}`, `The model provider ended the turn: ${failure.kind}. ${failure.message}`);
				return planText(undefined, d.now());
			}
			// Another model since the last failure: the switch to it worked, and its own tries count from 1.
			const sameModel = before?.model === model;
			const tried = before === undefined ? [] : [...before.tried, ...(sameModel ? [] : [before.model])];
			const recovery = await plan(childId, failure, { leafId, model, failures: sameModel ? before.failures + 1 : 1, tried });
			if (recovery === undefined) cancel(childId);
			else arm(childId, recovery);
			return planText(recovery, d.now());
		},
		async answered(childId) {
			cancel(childId);
			if ((await stored(childId)) !== undefined) await store(childId, undefined);
		},
		async start() {
			const leads = (await d.harness().snapshot(Recoveries, BACKGROUND_CONTEXT))?.leads ?? {};
			for (const [childId, recovery] of Object.entries(leads)) arm(childId, recovery);
		},
		close() {
			closed = true;
			for (const childId of [...timers.keys()]) cancel(childId);
		},
	};
}
