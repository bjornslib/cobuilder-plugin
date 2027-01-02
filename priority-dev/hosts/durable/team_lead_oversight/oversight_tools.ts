import { defineExtension, defineTool } from "@earendil-works/pi-durable";
import { int, obj, opt, str } from "@earendil-works/pi-schema";
import type { createBoard } from "@howaboua/pi-durable-board";
import { boardPostTool } from "../orchestrator_board/board_post_tool.ts";
import { listShapesTool, startShapeTool } from "../goal_delivery/shape_tools.ts";
import { type StartTeamLeadDeps, startTeamLeadTool } from "../goal_delivery/start_team_lead_tool.ts";
import { takeDownTool, type TakeDownToolDeps } from "../goal_delivery/take_down_tool.ts";
import type { ModelCheck } from "../host_config/model_check.ts";
import type { PolicySource } from "../policy_source/policy_source.ts";
import { boardPostGate } from "../steer_gate/steer_gate.ts";
import { steerTool, type SteerToolDeps } from "../steer_delivery/steer_tool.ts";
import { quoteTranscriptLines } from "../stop_delivery/team_lead_data_quote.ts";
import { sessionTranscript } from "../transcript_lookup/session_transcript_tool.ts";
import { leadIdOf } from "../team_lead_registry/lead_names.ts";
import { type RestartTeamLeadDeps, restartTeamLeadTool } from "../team_lead_registry/restart_team_lead_tool.ts";
import { inspectWorkspaceTool } from "../workspace_inspection/workspace_inspection_tool.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";

const text = (value: string) => [{ type: "text" as const, text: value }];

/** `tool`, which also takes the name of a team lead owned by the calling orchestrator as its `childId`. */
function byName<A extends { childId: string }, R extends unknown[], T>(
	namesFor: (callerId: string) => ReadonlyMap<string, string>,
	tool: { execute(args: A, api: { conversationId: unknown }, ...rest: R): T },
) {
	return {
		...tool,
		execute: (args: A, api: { conversationId: unknown }, ...rest: R) =>
			tool.execute({ ...args, childId: leadIdOf(namesFor(String(api.conversationId)), args.childId) }, api, ...rest),
	} as typeof tool;
}

/** The tools of the orchestrator. */
export function oversightTools(d: SteerToolDeps & { start: StartTeamLeadDeps["start"]; lead: StartTeamLeadDeps["lead"]; restart: RestartTeamLeadDeps["restart"]; takeDown: TakeDownToolDeps["takeDown"]; allowStart?: StartTeamLeadDeps["allowStart"]; allowRestart?: RestartTeamLeadDeps["allow"]; inspectorModel: string; route: Pick<TeamLeadRoute, "workFolder">; launch?: LaunchOptions; redact(text: string): string; board: ReturnType<typeof createBoard>; policy?: PolicySource; shapesDir?: string; modelCheck?: ModelCheck }) {
	const owns = (childId: string, callerId: string) => d.memory.refs.has(childId) && (d.leadOwner === undefined || d.leadOwner(childId) === callerId);
	const namesFor = (callerId: string) =>
		d.leadOwner === undefined ? d.memory.names : new Map([...d.memory.names].filter(([id]) => d.leadOwner!(id) === callerId));
	const steer = steerTool(d);
	const transcript = defineTool({
		name: "session_transcript",
		description: "Read raw lines of the session file of a team lead. Lines count from 1. `search` keeps the lines that hold the text.",
		parameters: obj({ childId: str(), from: opt(int()), to: opt(int()), search: opt(str()), maxBytes: opt(int()) }),
		replay: "safe",
		execute: async (args, api) => {
			if (!owns(args.childId, String(api.conversationId))) throw new Error(`Unknown team lead ${args.childId}`);
			const ref = d.memory.refs.get(args.childId);
			if (ref === undefined) throw new Error(`Unknown team lead ${args.childId}`);
			const { childId, ...range } = args;
			const { lines, truncated } = await sessionTranscript(d.ports, ref, Object.fromEntries(Object.entries(range).filter(([, value]) => value !== undefined)));
			return { output: text(quoteTranscriptLines(childId, lines.map(d.redact)) + (truncated ? "\n(The result is cut at maxBytes.)" : "")) };
		},
	});
	const inspect = inspectWorkspaceTool({ refs: d.memory.refs, route: d.route, ports: d.ports, codingHarness: d.codingHarness, inspectorModel: d.inspectorModel, redact: d.redact, owns, ...(d.launch === undefined ? {} : { launch: d.launch }) });
	const start = startTeamLeadTool({ start: d.start, lead: d.lead, harness: d.harness, now: d.now, ...(d.allowStart === undefined ? {} : { allowStart: d.allowStart }) });
	const post = boardPostTool({ board: d.board, gate: (args) => boardPostGate(args, d.memory.state(), d.policy?.current()), harness: d.harness, state: d.memory.state, notifier: d.notifier, now: d.now, redact: d.redact });
	const restart = restartTeamLeadTool({ restart: d.restart, known: (childId, callerId) => callerId === undefined ? d.memory.refs.has(childId) : owns(childId, callerId), ...(d.allowRestart === undefined ? {} : { allow: d.allowRestart }) });
	const takeDown = takeDownTool({ takeDown: d.takeDown, owns });
	const listShapes = listShapesTool(d.shapesDir);
	const startShape = startShapeTool({ start: d.start, lead: d.lead, harness: d.harness, now: d.now, ...(d.shapesDir === undefined ? {} : { shapesDir: d.shapesDir }), ...(d.modelCheck === undefined ? {} : { modelCheck: d.modelCheck }), ...(d.allowStart === undefined ? {} : { allowStart: d.allowStart }) });
	return defineExtension({ name: "team-lead-oversight", tools: [steer, byName(namesFor, transcript), byName(namesFor, inspect), start, post, byName(namesFor, restart), byName(namesFor, takeDown), listShapes, startShape] });
}
