import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Harness, Transaction } from "@earendil-works/pi-durable";
import type { createBoard } from "@howaboua/pi-durable-board";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { escapeAttribute } from "../stop_delivery/team_lead_data_quote.ts";
import { quoteJson } from "../team_lead_board/team_lead_board.ts";
import { type LeadSteerDeps, leadSteers } from "./lead_steers/lead_steers.ts";
import type { BoardSteer } from "./lead_steers/send_lead_steer.ts";
import { ORCHESTRATOR_ADDRESS, outboxTool, type WakeEntry, WakeOutbox } from "./wake_outbox.ts";

/** Posts of one author in one thread within this time of the first one share one input. */
const JOIN_MS = 5000;

export type WakeOptions = {
	/** Runs `run` after `ms` milliseconds, and answers the cancel. Omitted: setTimeout. */
	setTimer?(run: () => unknown, ms: number): () => void;
};

const defaultTimer = (run: () => unknown, ms: number) => {
	const timer = setTimeout(run, ms);
	return () => clearTimeout(timer);
};

const block = (e: WakeEntry) =>
	`<board-data author="${escapeAttribute(e.author)}" thread="${escapeAttribute(e.thread)}" message="${escapeAttribute(e.id)}">\n${quoteJson(e.text)}\n</board-data>`;

type Group = { id: string; members: string[]; input: string };

/** Freeze each group whose window ended, and answer the frozen groups. */
async function freeze(tx: Transaction, now: number): Promise<Group[]> {
	const box = await tx.doc(WakeOutbox);
	const waiting = Object.values(box.entries).sort((a, b) => a.at - b.at);
	for (const first of waiting) {
		if (box.entries[first.id] === undefined || first.group !== undefined || now < first.at + JOIN_MS) continue;
		const members = waiting.filter((e) => e.group === undefined && e.author === first.author && e.thread === first.thread && e.at < first.at + JOIN_MS);
		for (const member of members) member.group = first.id;
	}
	const groups = new Map<string, WakeEntry[]>();
	for (const entry of Object.values(box.entries).sort((a, b) => a.at - b.at)) {
		if (entry.group !== undefined) groups.set(entry.group, [...(groups.get(entry.group) ?? []), entry]);
	}
	return [...groups].map(([id, entries]) => ({ id, members: entries.map((e) => e.id), input: entries.map(block).join("\n") }));
}

/**
 * The wakes of board posts. `tool` wraps the `board` tool: a post that names the orchestrator enters the outbox, and a
 * post that names a team lead keeps its steer. `start` sends what an earlier host left, and the wake of each later post.
 */
export function boardWake(o: WakeOptions & Omit<LeadSteerDeps, "dropped"> & { now(): number; redact(text: string): string; leadName(childId: string): string | undefined }) {
	const setTimer = o.setTimer ?? defaultTimer;
	let target: { harness: Harness; orchestratorId: string } | undefined;
	let queue = Promise.resolve();
	const dropped = async ({ childId, threadId, lastMessageId }: BoardSteer) => {
		const text = `Team lead ${o.leadName(childId) ?? childId} (${childId}) does not run, so it was not told of the new post in board thread ${threadId}. A steer from you starts it.`;
		await admitHostInput(target!.harness, target!.orchestratorId, o.redact(text), `board-steer-dropped:${childId}:${threadId}:${lastMessageId}`);
	};
	const steers = leadSteers({ route: o.route, state: o.state, policy: o.policy, ask: o.ask, running: o.running, dropped, setTimer });

	const drain = async () => {
		const { harness, orchestratorId } = target!;
		const groups = await harness.commit((tx) => freeze(tx, o.now()), BACKGROUND_CONTEXT);
		for (const group of groups) {
			await admitHostInput(harness, orchestratorId, group.input, `board:${group.id}`);
			await harness.commit(async (tx) => {
				const box = await tx.doc(WakeOutbox);
				for (const id of group.members) delete box.entries[id];
			}, BACKGROUND_CONTEXT);
		}
	};
	const later = (entry: WakeEntry) => {
		const ms = entry.group === undefined ? Math.max(0, entry.at + JOIN_MS - o.now()) : 0;
		setTimer(() => {
			// A timer can fire 1 ms early, and `freeze` then skips the entry. A frozen entry does not wait.
			if (entry.group === undefined && o.now() < entry.at + JOIN_MS) return later(entry);
			queue = queue.then(drain).catch((error: unknown) => console.error("A board wake was not sent:", error));
		}, ms);
	};

	return {
		tool: (tool: ReturnType<typeof createBoard>["tool"]) => outboxTool(tool, { now: o.now, redact: o.redact, posted: later, namedLeads: steers.posted }),
		async start(harness: Harness, orchestratorId: string): Promise<void> {
			target = { harness, orchestratorId };
			// An entry that names only team leads is from an older host. Its steer is stale, so it is dropped.
			const entries = await harness.commit(async (tx) => {
				const box = await tx.doc(WakeOutbox);
				for (const [id, entry] of Object.entries(box.entries)) if (!entry.notify.includes(ORCHESTRATOR_ADDRESS)) delete box.entries[id];
				return Object.values(box.entries).map(({ id, at, group }) => ({ id, at, group }) as WakeEntry);
			}, BACKGROUND_CONTEXT);
			for (const entry of entries) later(entry);
			await steers.start(harness);
		},
	};
}
