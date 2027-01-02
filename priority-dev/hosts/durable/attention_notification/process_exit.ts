// A team lead that ends by itself with work open asks the engineer: one process-exit item, 30 seconds after the exit.
import { randomUUID } from "node:crypto";
import type { Harness, Storage } from "@earendil-works/pi-durable";
import { closeHeldSteer, findHeldSteer } from "../waiting_lead/held_steer.ts";
import { type AttentionItem, openAttentionItems } from "./attention_item.ts";
import { closeItem, type Closing } from "./closed_item.ts";
import { type AskDeps, openAsk } from "./open_ask.ts";

/** The wait after an exit: a stop from outside can end a team lead before the host. */
const EXIT_WAIT_MS = 30_000;

export type ExitTimer = (run: () => unknown, ms: number) => () => void;

const defaultTimer: ExitTimer = (run, ms) => {
	const timer = setTimeout(run, ms);
	return () => clearTimeout(timer);
};

type Store = { harness: Harness; storage: Storage };

export type ProcessExitDeps = Omit<AskDeps, "harness"> & {
	store(): Store;
	/** True when the newest Reading of the lead says done. Read at the end of the wait. */
	done(childId: string): boolean;
	running(childId: string): boolean;
	name(childId: string): string;
	owner?(childId: string): string | undefined;
	setTimer?: ExitTimer;
};

const itemsOf = async ({ harness, storage }: Store, childId: string) => (await openAttentionItems(harness, storage)).filter((item) => item.childId === childId);

export function processExits(d: ProcessExitDeps) {
	const setTimer = d.setTimer ?? defaultTimer;
	/** The cancel of the wait of each lead that ended. */
	const waits = new Map<string, () => void>();
	/** Leads intentionally taken down so an exit event does not arm a process-exit item. */
	const suppressed = new Set<string>();

	const drop = (childId: string) => {
		waits.get(childId)?.();
		waits.delete(childId);
	};

	const open = async (childId: string) => {
		waits.delete(childId);
		if (suppressed.has(childId) || d.done(childId) || d.running(childId)) return;
		const orchestratorId = d.owner?.(childId);
		await openAsk(
			{
				kind: "process-exit",
				childId,
				...(orchestratorId === undefined ? {} : { orchestratorId }),
				source: `exit:${childId}:${randomUUID()}`,
				text: `The process of team lead ${d.name(childId)} ended.`,
				reason: "Its newest stop does not say that the work is done.",
			},
			{ harness: d.store().harness, state: d.state, now: d.now, notifier: d.notifier },
		);
	};

	/** A stop, a steer, or a restart of the lead answers the question. */
	const withdraw = async (childId: string) => {
		const closing: Closing = { reason: "withdrawn", by: "host", closedAt: d.now(), answer: "The team lead went on." };
		for (const item of await itemsOf(d.store(), childId)) if (item.kind === "process-exit") await closeItem(d.store().harness, item.actionHash, closing);
	};

	return {
		exited(childId: string): void {
			if (suppressed.has(childId)) return;
			drop(childId);
			waits.set(childId, setTimer(() => open(childId).catch((error: unknown) => console.error(`The end of team lead ${childId} opened no item:`, error)), EXIT_WAIT_MS));
		},
		/** Suppress process-exit timers and items for an intentional take-down until restarted. */
		suppress(childId: string): void {
			suppressed.add(childId);
			drop(childId);
		},
		withdraw,
		/** Run the restart of a lead. A failed one changes nothing. */
		async restart(childId: string, run: () => Promise<void>): Promise<void> {
			suppressed.delete(childId);
			const before = waits.get(childId);
			await run();
			// The new process can have ended already, and that wait stays.
			if (waits.get(childId) === before) drop(childId);
			else before?.();
			await withdraw(childId);
		},
		/** The host stops: no wait goes on. */
		close(): void {
			suppressed.clear();
			for (const childId of [...waits.keys()]) drop(childId);
		},
	};
}

/** Dismiss of a process-exit item: close each open item of that team lead. */
export async function endTeamLead(store: Store, item: Readonly<AttentionItem>, closedAt: number): Promise<void> {
	const closing: Closing = { reason: "team lead ended", by: "engineer", closedAt, answer: "Dismissed with no answer." };
	for (const { actionHash } of await itemsOf(store, item.childId!)) {
		if ((await findHeldSteer(store.harness, actionHash)) === undefined) await closeItem(store.harness, actionHash, closing);
		else await closeHeldSteer(store.harness, actionHash, closing);
	}
}
