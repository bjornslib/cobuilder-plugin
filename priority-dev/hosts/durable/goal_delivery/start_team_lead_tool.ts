import { createHash } from "node:crypto";
import { BACKGROUND_CONTEXT, type Context } from "@earendil-works/chord/context";
import { type ConversationId, defineDocFamily, defineTool, type Harness } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import { escapeAttribute, escapeData } from "../stop_delivery/team_lead_data_quote.ts";

/** The document kind of one team lead that the orchestrator started with `start_team_lead`. The goal run log counts these documents. */
export const TEAM_LEAD_START_KIND = "priority.team_lead_start";

/** One start of a team lead by the orchestrator: the id of the team lead, its task, and the start time (ms since the epoch). */
export type TeamLeadStart = { childId: string; task: string; startedAt: number };

const TeamLeadStarts = defineDocFamily<TeamLeadStart, TeamLeadStart>({
	kind: TEAM_LEAD_START_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/** The conversation of the orchestrator that makes the call, and the context of the call. The start path reads the input of the turn from them. */
export type StartTurn = { conversationId: ConversationId; context: Context };

/** What the tool needs: the start path of the host, the harness that keeps the start, and the clock. */
export type StartTeamLeadDeps = { start(task: string, turn: StartTurn): Promise<{ childId: string }>; harness(): Harness; now(): number };

/**
 * The tool `start_team_lead` { task }: start one team lead on the path of the host, keep one Durable document of the start, and give the new childId
 * as a quoted data block. A repeat of the same task in this orchestrator conversation starts nothing new and names the same team lead.
 * A start that fails gives a stated failure, and a later call with that task tries again.
 */
export function startTeamLeadTool(d: StartTeamLeadDeps) {
	const starts = new Map<string, Promise<{ childId: string }>>();
	const startOnce = (task: string, turn: StartTurn) => {
		const key = createHash("sha256").update(task).digest("hex");
		const known = starts.get(key);
		if (known !== undefined) return known;
		const started = d.start(task, turn).then(async (lead) => {
			const record: TeamLeadStart = { childId: lead.childId, task, startedAt: d.now() };
			await d.harness().commit(async (tx) => {
				await tx.doc(TeamLeadStarts, key, record);
			}, BACKGROUND_CONTEXT);
			return lead;
		});
		starts.set(key, started);
		started.catch(() => starts.delete(key));
		return started;
	};
	return defineTool({
		name: "start_team_lead",
		description: "Start one team lead with a task. The result names the new team lead. A repeat of the same task starts nothing new.",
		parameters: obj({ task: str() }),
		replay: "unsafe",
		execute: async (args, api, context) => {
			let rows: string[];
			try {
				const { childId } = await startOnce(args.task, { conversationId: api.conversationId, context });
				rows = [`<team-lead-data childId="${escapeAttribute(childId)}">`, `started: ${escapeData(childId)}`];
			} catch (error) {
				rows = ['<team-lead-data childId="">', "started: none", `failure: ${escapeData(error instanceof Error ? error.message : String(error))}`];
			}
			const text = [...rows, `task: ${escapeData(args.task)}`, "</team-lead-data>"].join("\n");
			return { output: [{ type: "text" as const, text }] };
		},
	});
}
