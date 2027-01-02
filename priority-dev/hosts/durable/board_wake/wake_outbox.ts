import { defineDoc, type ToolExecutionApi, type Transaction } from "@earendil-works/pi-durable";
import type { createBoard } from "@howaboua/pi-durable-board";
import { keepRaiser, keepReply, raiserIn } from "../team_lead_board/blocker_threads.ts";
import { leadOfSeat, leadsAt } from "../team_lead_board/seat.ts";
import { givenArgs } from "../team_lead_board/team_lead_board.ts";
import { leadOrchestratorIn } from "../team_lead_registry/team_lead_records.ts";
import { keepLeadSteers } from "./lead_steers/lead_steers.ts";

type BoardTool = ReturnType<typeof createBoard>["tool"];

/** The board address of the orchestrator. */
export const ORCHESTRATOR_ADDRESS = "/root";

/** One post that names the orchestrator. `group` is the message id of the first post of a frozen group. */
export type WakeEntry = { id: string; thread: string; author: string; notify: string[]; text: string; at: number; group?: string; orchestratorId?: string };

/** The posts whose orchestrator wake is not yet sent. */
export const WakeOutbox = defineDoc<{ entries: Record<string, WakeEntry> }>({
	kind: "priority.board_wake_outbox",
	version: 1,
	scope: "session",
	initial: () => ({ entries: {} }),
	checkpointWhen: () => false,
});

/** True once this task stored its entry. A rerun gets Board's saved answer, and must not store a sent entry again. */
const Stored = defineDoc<{ stored: boolean }>({
	kind: "priority.board_wake_stored",
	version: 1,
	scope: "task",
	initial: () => ({ stored: false }),
	checkpointWhen: () => false,
});

const WRITES = new Set(["post", "reply", "set_status"]);

type Args = { action?: string; thread_id?: string; agents_to_notify?: string[]; text?: string; comment?: string };

/** True for a write into a thread that exists: a reply, or a post that names the thread. */
const answers = (args: Args) => args.action === "reply" || (args.action === "post" && !!args.thread_id);

/** The addresses that a post names, in full, without its author. */
function named(names: string[], author: string): string[] {
	const full = names.map((name) => (name.startsWith("/") ? name : `${author}/${name}`));
	return [...new Set(full)].filter((address) => address !== author);
}

/**
 * The arguments that Board gets. Board puts a notice of a named post into a running turn of that agent; the outbox alone tells the
 * orchestrator, so it is not named to Board and reads no post twice.
 */
const forBoard = (args: Args) =>
	args.agents_to_notify === undefined ? args : { ...args, agents_to_notify: args.agents_to_notify.filter((name) => name !== ORCHESTRATOR_ADDRESS) };

export type OutboxDeps = {
	now(): number;
	redact(text: string): string;
	/** Runs after the commit of a post that names the orchestrator. */
	posted(entry: WakeEntry): void;
	/** Runs after the commit of a post that keeps a steer of a team lead. */
	namedLeads(): void;
	/** Return the owning orchestrator id of `childId` when known. */
	leadOwner?(childId: string): string | undefined;
};

/** The team leads that a post steers: the named ones, and for an answer in a blocker thread its raiser, unless the raiser sends it. */
async function steeredLeads(tx: Transaction, answer: boolean, threadId: string, sender: string | undefined, notify: string[]): Promise<string[]> {
	const named = await leadsAt(tx, notify);
	const raiser = answer ? await raiserIn(tx, threadId) : undefined;
	return raiser === undefined || raiser === sender ? named : [...named, raiser];
}

type Post = { message_id: string; thread_id: string; author: string };
type Kept = { entry?: WakeEntry; leads?: boolean };

function wakeEntry(post: Post, args: Args, author: string, notify: string[], d: OutboxDeps, orchestratorId?: string): WakeEntry {
	const text = d.redact((args.action === "set_status" ? args.comment : args.text) ?? "");
	return { id: post.message_id, thread: post.thread_id, author, notify, text, at: d.now(), ...(orchestratorId === undefined ? {} : { orchestratorId }) };
}

/** Keep the wakes of one post, in the commit of the post. */
async function keepWakes(tx: Transaction, post: Post, args: Args, api: ToolExecutionApi, d: OutboxDeps): Promise<Kept> {
	const notify = named(args.agents_to_notify ?? [], post.author);
	const sender = await leadOfSeat(tx, api.conversationId);
	const childIds = await steeredLeads(tx, answers(args), post.thread_id, sender, notify);
	if (notify.length === 0 && childIds.length === 0) return {};
	const stored = await tx.doc(Stored, api.taskId);
	if (stored.stored) return {};
	stored.stored = true;
	if (answers(args)) await keepReply(tx, sender, post.thread_id);
	if (sender !== undefined) await keepRaiser(tx, sender, api.callId, post.thread_id, d.now());
	const leads = childIds.length > 0;
	if (leads) {
		const owners: Record<string, string> = {};
		for (const childId of childIds) {
			const owner = d.leadOwner?.(childId) ?? (await leadOrchestratorIn(tx, childId));
			if (owner !== undefined) owners[childId] = owner;
		}
		await keepLeadSteers(tx, childIds, post.thread_id, post.message_id, owners);
	}
	if (!notify.includes(ORCHESTRATOR_ADDRESS)) return { leads };
	const orchestratorId = sender === undefined ? String(api.conversationId) : (d.leadOwner?.(sender) ?? (await leadOrchestratorIn(tx, sender)));
	const entry = wakeEntry(post, args, sender ?? post.author, notify, d, orchestratorId);
	(await tx.doc(WakeOutbox)).entries[entry.id] = { ...entry, notify: [...notify] };
	return { entry, leads };
}

/** The `board` tool that keeps the wakes of a post in the same commit as the post, then calls `posted` and `namedLeads`. */
export function outboxTool(tool: BoardTool, d: OutboxDeps): BoardTool {
	const execute: BoardTool["execute"] = async (input, api, context) => {
		const args = givenArgs(input as Args);
		// An answer can name nobody and still wake: its thread can be a blocker.
		const wakes = answers(args) || (WRITES.has(args.action ?? "") && !!args.agents_to_notify?.length);
		if (!wakes) return tool.execute(args, api, context);
		const commit: ToolExecutionApi["commit"] = async (change, ...rest) => {
			let kept: Kept = {};
			const value = await api.commit(async (tx) => {
				const result = await change(tx);
				kept = await keepWakes(tx, result as Post, args, api, d);
				return result;
			}, ...rest);
			if (kept.entry !== undefined) d.posted(kept.entry);
			if (kept.leads) d.namedLeads();
			return value;
		};
		return tool.execute(forBoard(args), Object.assign(Object.create(api), { commit }) as ToolExecutionApi, context);
	};
	return { ...tool, execute };
}
