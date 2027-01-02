import { createHash } from "node:crypto";
import { BACKGROUND_CONTEXT, type Context } from "@earendil-works/chord/context";
import { type ConversationId, defineDocFamily, defineTool, type Harness, type Transaction } from "@earendil-works/pi-durable";
import { arr, obj, oneOf, opt, str } from "@earendil-works/pi-schema";
import { escapeAttribute, escapeData } from "../stop_delivery/team_lead_data_quote.ts";
import { REFUSED_DETAILS } from "../team_lead_oversight/refused_call_guard.ts";
import { type LaunchRole, parseLaunchInput } from "./launch_spec.ts";

/** The document kind of one team lead that the orchestrator started with `start_team_lead`. The goal run log counts these documents. */
export const TEAM_LEAD_START_KIND = "priority.team_lead_start";

/** One start of a team lead by the orchestrator: the id of the team lead, its task, and the start time (ms since the epoch). */
export type TeamLeadStart = { childId: string; task: string; startedAt: number; orchestratorId?: string };

const TeamLeadStarts = defineDocFamily<TeamLeadStart, TeamLeadStart>({
	kind: TEAM_LEAD_START_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/** The stored start of a call, or undefined. */
export const findStart = (harness: Harness, key: string) => harness.snapshot(TeamLeadStarts, key, BACKGROUND_CONTEXT);

/** Store the start of the call of `key` in the commit of the caller. */
export async function recordStart(tx: Transaction, key: string, record: TeamLeadStart): Promise<void> {
	await tx.doc(TeamLeadStarts, key, record);
}

/** The conversation of the orchestrator that makes the call, the context of the call, and the key of the call. The start path reads the input of the turn from them. */
export type StartTurn = { conversationId: ConversationId; context: Context; key: string };

/** A team lead that the start path started. `access` is the line of the result on what its repo gives, when there is something to say. */
export type StartedByTool = { childId: string; name: string; address: string; access?: string };

/** Normalized launch options passed from `start_team_lead` into the host start path. */
export type StartTeamLeadAsked = Omit<LaunchRole, "task"> & { name?: string };

/** What the tool needs: the start path of the host, the team lead of a stored start, the harness that keeps the start, and the clock. */
export type StartTeamLeadDeps = {
	start(task: string, turn: StartTurn, asked?: StartTeamLeadAsked): Promise<StartedByTool>;
	lead(childId: string): Promise<StartedByTool>;
	harness(): Harness;
	now(): number;
	/** Return false when the goal reached its budget and no new team lead may start. */
	allowStart?(orchestratorId?: string): Promise<boolean>;
};

const START_PARAMETERS = obj(
	{
		task: str(),
		role: opt(str()),
		name: opt(str()),
		repo: opt(str()),
		models: opt(arr(str())),
		workspace: opt(oneOf(["own", "shared-one-writer", "shared-multi-writer"])),
		sharedWith: opt(str()),
		access: opt(oneOf(["read-write", "read"])),
		baseCommit: opt(str()),
	},
	{ open: true },
);

function callKeyFor(conversationId: ConversationId, launch: LaunchRole, rawName?: string, rawRole?: string): string {
	const parts: unknown[] = [String(conversationId), launch.task, rawName ?? rawRole ?? "", launch.repo ?? ""];
	if (launch.models !== undefined) parts.push({ models: launch.models });
	if (launch.workspace !== undefined && launch.workspace !== "own") parts.push({ workspace: launch.workspace });
	if (launch.sharedWith !== undefined) parts.push({ sharedWith: launch.sharedWith });
	if (launch.access !== undefined && launch.access !== "read-write") parts.push({ access: launch.access });
	if (launch.baseCommit !== undefined) parts.push({ baseCommit: launch.baseCommit });
	return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

/**
 * The tool `start_team_lead`: accepts unified `LaunchRole` fields or legacy `{ task, name?, repo? }`, validates a closed schema via `parseLaunchInput`,
 * keeps one Durable document per distinct launch key, and returns the quoted `<team-lead-data>` block.
 */
export function startTeamLeadTool(d: StartTeamLeadDeps) {
	const starts = new Map<string, ReturnType<StartTeamLeadDeps["start"]>>();
	const start = async (launch: LaunchRole, askedName: string | undefined, turn: StartTurn) => {
		const stored = await findStart(d.harness(), turn.key);
		if (stored !== undefined) return d.lead(stored.childId);
		const { task, ...rest } = launch;
		const lead = await d.start(task, turn, { ...rest, ...(askedName === undefined ? {} : { name: askedName }) });
		const record: TeamLeadStart = { childId: lead.childId, task, startedAt: d.now(), orchestratorId: String(turn.conversationId) };
		await d.harness().commit((tx) => recordStart(tx, turn.key, record), BACKGROUND_CONTEXT);
		return lead;
	};
	const startOnce = (raw: unknown, turn: Omit<StartTurn, "key">) => {
		const launch = parseLaunchInput(raw);
		const rawObj = raw as { name?: string; role?: string };
		const rawName = typeof rawObj.name === "string" && rawObj.name !== "" ? rawObj.name : undefined;
		const rawRole = typeof rawObj.role === "string" && rawObj.role !== "" ? rawObj.role : undefined;
		const key = callKeyFor(turn.conversationId, launch, rawName, rawRole);
		const known = starts.get(key);
		if (known !== undefined) return known;
		const started = start(launch, rawName ?? rawRole, { ...turn, key });
		starts.set(key, started);
		started.catch(() => starts.delete(key));
		return started;
	};
	return defineTool({
		name: "start_team_lead",
		description: "Start one team lead with a task and role (or legacy name), and optionally models (ordered provider/modelId fallbacks), workspace (own, shared-one-writer, shared-multi-writer), sharedWith, access (read-write or read), repo (a GitHub link or owner/name), and baseCommit. The result states the new team lead, its name, and its board address. A repeat of the same launch description starts nothing new. With a repo, the team lead gets a clone of it and the GitHub token, on a new branch from the default branch. The host gives the repo only when the message of the engineer that started this turn names it: by `repo:owner/name`, or, for a repo of the config file, by a link or by owner/name. Such a repo also gives its secrets, and the line `access:` of the result names them. A start that lacks what the message gives starts nothing: it waits for a press of the engineer on an attention item, and the result states the item. Do not call again for it. Else the start is refused with the reason.",
		parameters: START_PARAMETERS,
		replay: "unsafe",
		execute: async (args, api, context) => {
			let rows: string[];
			let refused = false;
			let terminate = false;
			try {
				if (d.allowStart !== undefined && !(await d.allowStart(String(api.conversationId)))) {
					terminate = true;
					throw new Error("The goal reached its cost target, so no team lead can start.");
				}
				const { childId, name, address, access } = await startOnce(args, { conversationId: api.conversationId, context });
				rows = [`<team-lead-data childId="${escapeAttribute(childId)}">`, `started: ${escapeData(childId)}`, `name: ${escapeData(name)}`, `address: ${escapeData(address)}`, ...(access === undefined ? [] : [escapeData(access)])];
			} catch (error) {
				refused = true;
				rows = ['<team-lead-data childId="">', "started: none", `failure: ${escapeData(error instanceof Error ? error.message : String(error))}`];
			}
			const taskText = typeof args.task === "string" ? args.task : "";
			const text = [...rows, `task: ${escapeData(taskText)}`, "</team-lead-data>"].join("\n");
			return { output: [{ type: "text" as const, text }], ...(refused ? { details: REFUSED_DETAILS } : {}), ...(terminate ? { control: { terminate: true } } : {}) };
		},
	});
}
