import { createHash } from "node:crypto";
import { BACKGROUND_CONTEXT, type Context } from "@earendil-works/chord/context";
import { type ConversationId, defineDocFamily, defineTool, type Harness } from "@earendil-works/pi-durable";
import { obj, opt, str } from "@earendil-works/pi-schema";
import { escapeAttribute, escapeData } from "../stop_delivery/team_lead_data_quote.ts";
import { REFUSED_DETAILS } from "../team_lead_oversight/refused_call_guard.ts";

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

/** A team lead that the start path started. `access` is the line of the result on what its repo gives, when there is something to say. */
export type StartedByTool = { childId: string; name: string; address: string; access?: string };

/** What the tool needs: the start path of the host, the harness that keeps the start, and the clock. */
export type StartTeamLeadDeps = { start(task: string, turn: StartTurn, asked?: { name?: string; repo?: string }): Promise<StartedByTool>; harness(): Harness; now(): number };

/**
 * The tool `start_team_lead` { task, name?, repo? }: start one team lead on the path of the host, keep one Durable document of the start, and give the new childId,
 * name and board address as a quoted data block. A repeat of the same task, name, and repo in this orchestrator conversation
 * starts nothing new and names the same team lead. A start that fails gives a stated failure, and a later call with the same arguments tries again.
 */
export function startTeamLeadTool(d: StartTeamLeadDeps) {
	const starts = new Map<string, ReturnType<StartTeamLeadDeps["start"]>>();
	const startOnce = ({ task, name = "", repo = "" }: { task: string; name?: string; repo?: string }, turn: StartTurn) => {
		const key = createHash("sha256").update(JSON.stringify([task, name, repo])).digest("hex");
		const known = starts.get(key);
		if (known !== undefined) return known;
		const started = d.start(task, turn, { name, ...(repo === "" ? {} : { repo }) }).then(async (lead) => {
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
		description: "Start one team lead with a task, and optionally a name (1 to 32 letters, digits, spaces, _ or -) and a repo (a GitHub link or owner/name). The result states the new team lead, its name, and its board address. A repeat of the same task, name, and repo starts nothing new. With a repo, the team lead gets a clone of it and the GitHub token, on a new branch from the default branch. The host gives the repo only when the message of the engineer that started this turn names it: by `repo:owner/name`, or, for a repo of the config file, by a link or by owner/name. Such a repo also gives its secrets, and the line `access:` of the result names them. Else the start is refused with the reason.",
		parameters: obj({ task: str(), name: opt(str()), repo: opt(str()) }),
		replay: "unsafe",
		execute: async (args, api, context) => {
			let rows: string[];
			let refused = false;
			try {
				const { childId, name, address, access } = await startOnce(args, { conversationId: api.conversationId, context });
				rows = [`<team-lead-data childId="${escapeAttribute(childId)}">`, `started: ${escapeData(childId)}`, `name: ${escapeData(name)}`, `address: ${escapeData(address)}`, ...(access === undefined ? [] : [escapeData(access)])];
			} catch (error) {
				refused = true;
				rows = ['<team-lead-data childId="">', "started: none", `failure: ${escapeData(error instanceof Error ? error.message : String(error))}`];
			}
			const text = [...rows, `task: ${escapeData(args.task)}`, "</team-lead-data>"].join("\n");
			return { output: [{ type: "text" as const, text }], ...(refused ? { details: REFUSED_DETAILS } : {}) };
		},
	});
}
