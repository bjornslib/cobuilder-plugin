import { defineExtension, defineTool, type Harness } from "@earendil-works/pi-durable";
import { arr, bool, int, obj, opt, str } from "@earendil-works/pi-schema";
import type { createBoard } from "@howaboua/pi-durable-board";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { attentionOnBlocked, type Notifier } from "../attention_notification/attention_notifier.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { boardPostTool } from "../orchestrator_board/board_post_tool.ts";
import { type StartTeamLeadDeps, startTeamLeadTool } from "../goal_delivery/start_team_lead_tool.ts";
import type { PolicySource } from "../policy_source/policy_source.ts";
import { boardPostGate, type GateDecision } from "../steer_gate/steer_gate.ts";
import { steerTeamLead, type SteerDeps, type SteerOutcome } from "../steer_delivery/steer_team_lead_tool.ts";
import { quoteTranscriptLines } from "../stop_delivery/team_lead_data_quote.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { sessionTranscript } from "../transcript_lookup/session_transcript_tool.ts";
import { type RestartTeamLeadDeps, restartTeamLeadTool } from "../team_lead_registry/restart_team_lead_tool.ts";
import { inspectWorkspaceTool } from "../workspace_inspection/workspace_inspection_tool.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import type { Memory, OversightEvent, OversightHostOptions } from "./oversight_host.ts";
import { REFUSED_DETAILS } from "./refused_call_guard.ts";

const text = (value: string) => [{ type: "text" as const, text: value }];

export const STEER_RESULT: Record<SteerOutcome, string> = {
	sent: "Steer outcome: sent. The steer went to the team lead.",
	stale: "Steer outcome: stale. A newer reading of the team lead arrived, so nothing was sent. Read the new stop first.",
	blocked: "Steer outcome: blocked. The steer gate did not allow it, nothing was sent, and an attention item is open for the engineer.",
	duplicate: "Steer outcome: duplicate. This steer was already sent, so nothing was sent again.",
};

/** The tools of the orchestrator. `steering` is the steer of the host, which ends the hold of a waiting lead. */
export function oversightTools(d: { start: StartTeamLeadDeps["start"]; memory: Pick<Memory, "refs" | "state">; ports: ProcessPort; restart: RestartTeamLeadDeps["restart"]; steering: Pick<TeamLeadRoute, "steer">; notifier: Notifier; gate: NonNullable<SteerDeps["gate"]>; decider: OversightHostOptions["decider"]; now(): number; observe(event: OversightEvent): void; harness(): Harness; codingHarness: CodingHarnessAdapter; inspectorModel: string; launch?: LaunchOptions; redact(text: string): string; board: ReturnType<typeof createBoard>; policy?: PolicySource }) {
	const steer = defineTool({
		name: "steer_team_lead",
		description: "Send one steer to a team lead. The steer gate decides first, and a steer that it does not allow is not sent.",
		parameters: obj({
			childId: str(),
			text: str(),
			followsD1: bool(),
			stepIds: opt(arr(int())),
			readingHash: opt(str()),
		}),
		replay: "safe",
		execute: async (args) => {
			const call = { childId: args.childId, text: args.text, followsD1: args.followsD1, ...(args.stepIds === undefined ? {} : { stepIds: args.stepIds }), ...(args.readingHash === undefined ? {} : { readingHash: args.readingHash }) };
			const harness = d.harness();
			const decided: GateDecision[] = [];
			const outcome = await steerTeamLead(call, {
				state: d.memory.state,
				gate: d.gate,
				...(d.decider === undefined ? {} : { decider: d.decider }),
				route: d.steering,
				harness,
				ports: d.ports,
				session: d.codingHarness.session,
				now: d.now,
				onDecided: (decision) => {
					decided.push(decision);
					d.observe({ kind: "steer_decided", childId: call.childId, decision });
				},
				onBlocked: attentionOnBlocked({ harness, state: d.memory.state, notifier: d.notifier, steer: { text: call.text, now: d.now } }),
			});
			const decision = decided[0];
			if (decision !== undefined && outcome === "sent") d.observe({ kind: "steer_sent", childId: call.childId, actionHash: decision.actionHash });
			const why = decision !== undefined && outcome === "blocked" ? ` The verdict is ${decision.verdict}, by the rule ${decision.ruleId}.` : "";
			return { output: text(STEER_RESULT[outcome] + why), ...(outcome === "blocked" ? { details: REFUSED_DETAILS } : {}) };
		},
	});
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
	const inspect = inspectWorkspaceTool({ refs: d.memory.refs, ports: d.ports, codingHarness: d.codingHarness, inspectorModel: d.inspectorModel, redact: d.redact, ...(d.launch === undefined ? {} : { launch: d.launch }) });
	const start = startTeamLeadTool({ start: d.start, harness: d.harness, now: d.now });
	const post = boardPostTool({ board: d.board, gate: (args) => boardPostGate(args, d.memory.state(), d.policy?.current()), harness: d.harness, state: d.memory.state, notifier: d.notifier, now: d.now, redact: d.redact });
	return defineExtension({ name: "team-lead-oversight", tools: [steer, transcript, inspect, start, post, restartTeamLeadTool({ restart: d.restart, known: (childId) => d.memory.refs.has(childId) })] });
}
