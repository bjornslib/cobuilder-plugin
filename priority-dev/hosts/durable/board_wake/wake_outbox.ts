import { defineDoc, type ToolExecutionApi } from "@earendil-works/pi-durable";
import type { createBoard } from "@howaboua/pi-durable-board";
import { keepRaiser } from "../team_lead_board/blocker_threads.ts";
import { leadOfSeat, leadsAt } from "../team_lead_board/seat.ts";
import { givenArgs } from "../team_lead_board/team_lead_board.ts";
import { keepLeadSteers } from "./lead_steers/lead_steers.ts";

type BoardTool = ReturnType<typeof createBoard>["tool"];

/** The board address of the orchestrator. */
export const ORCHESTRATOR_ADDRESS = "/root";

/** One post that names the orchestrator. `group` is the message id of the first post of a frozen group. */
export type WakeEntry = { id: string; thread: string; author: string; notify: string[]; text: string; at: number; group?: string };

/** The posts whose orchestrator wake is not yet sent, and the count of wake inputs of one day (days since the epoch). */
export const WakeOutbox = defineDoc<{ entries: Record<string, WakeEntry>; day: number; sent: number }>({
	kind: "priority.board_wake_outbox",
	version: 1,
	scope: "session",
	initial: () => ({ entries: {}, day: 0, sent: 0 }),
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

type Args = { action?: string; agents_to_notify?: string[]; text?: string; comment?: string };

/** The addresses that a post names, in full, without its author. */
function named(names: string[], author: string): string[] {
	const full = names.map((name) => (name.startsWith("/") ? name : `${author}/${name}`));
	return [...new Set(full)].filter((address) => address !== author);
}

export type OutboxDeps = {
	now(): number;
	redact(text: string): string;
	/** Runs after the commit of a post that names the orchestrator. */
	posted(entry: WakeEntry): void;
	/** Runs after the commit of a post that names a team lead. */
	namedLeads(): void;
};

/** The `board` tool that keeps the wakes of a post in the same commit as the post, then calls `posted` and `namedLeads`. */
export function outboxTool(tool: BoardTool, d: OutboxDeps): BoardTool {
	const execute: BoardTool["execute"] = async (input, api, context) => {
		const args = givenArgs(input as Args);
		if (!WRITES.has(args.action ?? "") || !args.agents_to_notify?.length) return tool.execute(args, api, context);
		let written: WakeEntry | undefined;
		let leads = false;
		const commit: ToolExecutionApi["commit"] = async (change, ...rest) => {
			const value = await api.commit(async (tx) => {
				const result = await change(tx);
				const post = result as { message_id: string; thread_id: string; author: string };
				const stored = await tx.doc(Stored, api.taskId);
				const notify = named(args.agents_to_notify!, post.author);
				if (stored.stored || notify.length === 0) return result;
				stored.stored = true;
				const sender = await leadOfSeat(tx, api.conversationId);
				if (sender !== undefined) await keepRaiser(tx, sender, post.thread_id);
				const childIds = await leadsAt(tx, notify);
				if (childIds.length > 0) {
					await keepLeadSteers(tx, childIds, post.thread_id, post.message_id);
					leads = true;
				}
				if (!notify.includes(ORCHESTRATOR_ADDRESS)) return result;
				written = {
					id: post.message_id,
					thread: post.thread_id,
					author: sender ?? post.author,
					notify,
					text: d.redact((args.action === "set_status" ? args.comment : args.text) ?? ""),
					at: d.now(),
				};
				(await tx.doc(WakeOutbox)).entries[written.id] = { ...written, notify: [...notify] };
				return result;
			}, ...rest);
			if (written !== undefined) d.posted(written);
			if (leads) d.namedLeads();
			return value;
		};
		return tool.execute(args, Object.assign(Object.create(api), { commit }) as ToolExecutionApi, context);
	};
	return { ...tool, execute };
}
