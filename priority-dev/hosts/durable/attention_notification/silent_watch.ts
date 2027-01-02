// The watch for silent stops (openrig-borrowings E8): each minute, one question item for each stop that stayed silent for 30 minutes.
import type { Harness, Storage } from "@earendil-works/pi-durable";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { openBlocker } from "../team_lead_board/blocker_threads.ts";
import type { Memory } from "../team_lead_oversight/team_lead_memory.ts";
import { reportedSilent, saveSilentReported } from "../team_lead_registry/team_lead_records.ts";
import { openAttentionItems } from "./attention_item.ts";
import { closeItem } from "./closed_item.ts";
import { type AskDeps, openAsk } from "./open_ask.ts";
import { type SilentFacts, silentLeads } from "./silent_stop.ts";

const LOOK_MS = 60_000;
const LABEL = "Silent stop";

export type SilentWatchDeps = Omit<AskDeps, "harness"> & {
	store(): { harness: Harness; storage: Storage };
	route: Pick<TeamLeadRoute, "running" | "turnRunning">;
	memory: Pick<Memory, "started" | "newest" | "reading" | "checks" | "names">;
	owner?(childId: string): string | undefined;
	/** Runs `run` each `ms` and returns the cancel. Omitted: an interval that does not keep the process alive. */
	every?(ms: number, run: () => Promise<void>): () => void;
};

const interval = (ms: number, run: () => Promise<void>) => {
	const timer = setInterval(() => void run(), ms);
	timer.unref();
	return () => clearInterval(timer);
};

/** A new stop answers the item of the stop before it. */
async function overtake({ store, now }: SilentWatchDeps, childId: string): Promise<void> {
	const { harness, storage } = store();
	const closing = { reason: "overtaken", by: "host", closedAt: now(), answer: "The team lead stopped again." } as const;
	for (const item of await openAttentionItems(harness, storage)) {
		if (item.childId === childId && item.label === LABEL) await closeItem(harness, item.actionHash, closing);
	}
}

function factsOf({ route, memory }: SilentWatchDeps, childId: string, live: Set<string>, reported: Set<string>): SilentFacts {
	return {
		childId,
		idleSince: memory.started.get(childId)?.lastStopAt,
		live: live.has(childId),
		ended: route.running?.(childId) !== true,
		turnRunning: route.turnRunning?.(childId) === true,
		// The Reading of an earlier stop says nothing of a stop that was not read.
		done: memory.newest.get(childId)?.reading.result?.status === "done" && memory.reading.get(childId)?.state !== "not read",
		checking: memory.checks.get(childId)?.result?.state === "running",
		reported: reported.has(childId),
	};
}

/** Open the item of one silent stop, and remember it in the record of its team lead. */
async function report(d: SilentWatchDeps, childId: string): Promise<void> {
	const { harness } = d.store();
	const thread = await openBlocker(harness, childId);
	const blocker = thread === undefined ? "" : ` Its blocker thread ${thread} has no reply.`;
	const orchestratorId = d.owner?.(childId);
	await openAsk(
		{
			kind: "question",
			label: LABEL,
			childId,
			...(orchestratorId === undefined ? {} : { orchestratorId }),
			source: `silent:${childId}:${d.memory.started.get(childId)!.lastStopAt}`,
			text: `Team lead ${d.memory.names.get(childId) ?? childId} stopped and has been idle for 30 minutes.${blocker}`,
			reason: "Its newest stop does not say that the work is done, and nothing else asks you about it.",
		},
		{ harness, state: d.state, now: d.now, notifier: d.notifier },
	);
	await saveSilentReported(harness, childId, true);
}

export function silentStopWatch(d: SilentWatchDeps) {
	/** The team leads that stopped in this host run. A stored stop of an earlier run gives no item. */
	const live = new Set<string>();

	const scan = async () => {
		const { harness, storage } = d.store();
		const reported = await reportedSilent(harness);
		const open = new Set((await openAttentionItems(harness, storage)).flatMap((item) => item.childId ?? []));
		const leads = [...d.memory.started.keys()].map((childId) => factsOf(d, childId, live, reported));
		for (const childId of silentLeads(leads, open, d.now())) await report(d, childId);
	};

	let running: Promise<void> | undefined;
	const look = () =>
		(running ??= scan()
			.catch((error: unknown) => console.error("The look for silent stops failed:", error))
			.finally(() => (running = undefined)));

	return {
		close: (d.every ?? interval)(LOOK_MS, look),
		/** Deliver one stop of a team lead. No look sees the stop before the end of its delivery. */
		async stopped(childId: string, deliver: () => Promise<void>): Promise<void> {
			live.delete(childId);
			// Not before the delivery: the stop takes its place in the lead thread with no wait on this.
			const overtaken = overtake(d, childId).catch((error: unknown) => console.error(`The silent stop item of team lead ${childId} did not close:`, error));
			try {
				await deliver();
			} finally {
				await overtaken;
				await saveSilentReported(d.store().harness, childId, false);
				live.add(childId);
			}
		},
	};
}
