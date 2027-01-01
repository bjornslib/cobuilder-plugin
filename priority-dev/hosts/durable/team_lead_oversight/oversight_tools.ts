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

/** `tool`, which also takes the name of a team lead as its `childId`. */
function byName<A extends { childId: string }, R extends unknown[], T>(names: ReadonlyMap<string, string>, tool: { execute(args: A, ...rest: R): T }) {
	return { ...tool, execute: (args: A, ...rest: R) => tool.execute({ ...args, childId: leadIdOf(names, args.childId) }, ...rest) } as typeof tool;
}

/** The tools of the orchestrator. */
export function oversightTools(d: SteerToolDeps & { start: StartTeamLeadDeps["start"]; lead: StartTeamLeadDeps["lead"]; restart: RestartTeamLeadDeps["restart"]; takeDown: TakeDownToolDeps["takeDown"]; allowStart?: StartTeamLeadDeps["allowStart"]; allowRestart?: RestartTeamLeadDeps["allow"]; inspectorModel: string; route: Pick<TeamLeadRoute, "workFolder">; launch?: LaunchOptions; redact(text: string): string; board: ReturnType<typeof createBoard>; policy?: PolicySource; shapesDir?: string; modelCheck?: ModelCheck }) {
	const steer = steerTool(d);
	const transcript = defineTool({
		name: "session_transcript",
		description: "Read raw lines of the session file of a team lead. Lines count from 1. `search` keeps the lines that hold the text.",
		parameters: obj({ childId: str(), from: opt(int()), to: opt(int()), search: opt(str()), maxBytes: opt(int()) }),
		replay: "safe",
		execute: async (args) => {
			const ref = d.memory.refs.get(args.childId);
			if (ref === undefined) throw new Error(`Unknown team lead ${args.childId}`);
			const { childId, ...range } = args;
			const { lines, truncated } = await sessionTranscript(d.ports, ref, Object.fromEntries(Object.entries(range).filter(([, value]) => value !== undefined)));
			return { output: text(quoteTranscriptLines(childId, lines.map(d.redact)) + (truncated ? "\n(The result is cut at maxBytes.)" : "")) };
		},
	});
	const inspect = inspectWorkspaceTool({ refs: d.memory.refs, route: d.route, ports: d.ports, codingHarness: d.codingHarness, inspectorModel: d.inspectorModel, redact: d.redact, ...(d.launch === undefined ? {} : { launch: d.launch }) });
	const start = startTeamLeadTool({ start: d.start, lead: d.lead, harness: d.harness, now: d.now, ...(d.allowStart === undefined ? {} : { allowStart: d.allowStart }) });
	const post = boardPostTool({ board: d.board, gate: (args) => boardPostGate(args, d.memory.state(), d.policy?.current()), harness: d.harness, state: d.memory.state, notifier: d.notifier, now: d.now, redact: d.redact });
	const restart = restartTeamLeadTool({ restart: d.restart, known: (childId) => d.memory.refs.has(childId), ...(d.allowRestart === undefined ? {} : { allow: d.allowRestart }) });
	const takeDown = takeDownTool({ takeDown: d.takeDown });
	const listShapes = listShapesTool(d.shapesDir);
	const startShape = startShapeTool({ start: d.start, lead: d.lead, harness: d.harness, now: d.now, ...(d.shapesDir === undefined ? {} : { shapesDir: d.shapesDir }), ...(d.modelCheck === undefined ? {} : { modelCheck: d.modelCheck }), ...(d.allowStart === undefined ? {} : { allowStart: d.allowStart }) });
	const { names } = d.memory;
	return defineExtension({ name: "team-lead-oversight", tools: [steer, byName(names, transcript), byName(names, inspect), start, post, byName(names, restart), byName(names, takeDown), listShapes, startShape] });
}
