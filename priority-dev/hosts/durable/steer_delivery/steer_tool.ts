// The tool `steer_team_lead` of the orchestrator: a lead by its name or its id, and the text.
import { createHash } from "node:crypto";
import { defineTool, type Harness } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import { attentionOnBlocked, type Notifier } from "../attention_notification/attention_notifier.ts";
import { ASK_REASON, isEscalation, openAsk } from "../attention_notification/open_ask.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { telegramInputOf } from "../goal_delivery/held_start.ts";
import type { GateDecision } from "../steer_gate/steer_gate.ts";
import { leadIdOf } from "../team_lead_registry/lead_names.ts";
import { REFUSED_DETAILS } from "../team_lead_oversight/refused_call_guard.ts";
import type { OversightEvent } from "../team_lead_oversight/oversight_host.ts";
import type { Memory } from "../team_lead_oversight/team_lead_memory.ts";
import { type SteerDeps, steerTeamLead, type SteerOutcome } from "./steer_team_lead_tool.ts";

export const STEER_RESULT: Record<SteerOutcome, string> = {
	sent: "Steer outcome: sent. The steer went to the team lead.",
	blocked: "Steer outcome: blocked. The steer gate did not allow it, nothing was sent, and an attention item is open for the engineer.",
	duplicate: "Steer outcome: duplicate. This steer was already sent, so nothing was sent again.",
};

const ASKED_RESULT = "Steer outcome: not sent. The text is an escalation, so an attention item asks the engineer, and nothing went to the team lead.";

export type SteerToolDeps = Pick<SteerDeps, "ports" | "post" | "now"> & {
	decider: SteerDeps["decider"] | undefined;
	gate: NonNullable<SteerDeps["gate"]>;
	memory: Pick<Memory, "refs" | "state" | "names">;
	codingHarness: CodingHarnessAdapter;
	/** The steer of the host, which ends the hold of a waiting lead. */
	steering: SteerDeps["route"];
	restart: NonNullable<SteerDeps["start"]>;
	harness(): Harness;
	notifier: Notifier;
	observe(event: OversightEvent): void;
	/** Return false when the goal reached its budget and no steer may be sent. */
	allow?(childId: string): Promise<boolean>;
};

/** The gate with an action hash of this steer alone, so identical held steers are apart. */
const gateOfSteer = (gate: SteerToolDeps["gate"], steerId: string): SteerToolDeps["gate"] => (call, state) => {
	const decision = gate(call, state);
	return { ...decision, actionHash: createHash("sha256").update(`${decision.actionHash} ${steerId}`).digest("hex") };
};

function resultText(outcome: SteerOutcome, decision: GateDecision | undefined, names: Memory["names"], childId: string): string {
	if (outcome !== "blocked" || decision === undefined) return STEER_RESULT[outcome];
	const verdict = `The verdict is ${decision.verdict}, by the rule ${decision.ruleId}.`;
	if (names.has(childId)) return `${STEER_RESULT.blocked} ${verdict}`;
	return `Steer outcome: blocked. No team lead has this name or id, so nothing was sent and the engineer got no item. ${verdict} The team leads are: ${[...names.values()].join(", ")}.`;
}

/** Open the question item of a steer that is an escalation. */
async function askInstead(d: SteerToolDeps, childId: string, text: string, source: string, from: string | undefined, orchestratorId: string) {
	const known = d.memory.names.has(childId) ? { childId } : {};
	const ask = { kind: "question" as const, ...known, orchestratorId, source, text, reason: ASK_REASON, ...(from === undefined ? {} : { from }) };
	await openAsk(ask, { harness: d.harness(), state: d.memory.state, now: d.now, notifier: d.notifier });
	return { output: [{ type: "text" as const, text: ASKED_RESULT }], details: REFUSED_DETAILS };
}

export function steerTool(d: SteerToolDeps) {
	return defineTool({
		name: "steer_team_lead",
		description: "Send one steer to a team lead, by its name or its id, at any time. It starts a stopped lead. The steer gate decides first, and a steer that it does not allow is not sent.",
		parameters: obj({ childId: str(), text: str() }),
		replay: "safe",
		execute: async (args, api, context) => {
			// An unknown name stays as it is, so the gate denies it.
			const childId = leadIdOf(d.memory.names, args.childId);
			if (d.allow !== undefined && !(await d.allow(childId))) {
				return { output: [{ type: "text" as const, text: "Steer outcome: blocked. The goal reached its cost target, so nothing was sent." }], details: REFUSED_DETAILS, control: { terminate: true } };
			}
			const steerId = String(api.taskId);
			const orchestratorId = String(api.conversationId);
			if (isEscalation(args.text)) return askInstead(d, childId, args.text, `steer:${steerId}`, await telegramInputOf(d.harness(), api.conversationId, context), orchestratorId);
			const harness = d.harness();
			let decision: GateDecision | undefined;
			let behind = false;
			const post: SteerDeps["post"] = d.post && (async (...steer) => {
				const posted = await d.post!(...steer);
				behind = posted === undefined;
				return posted;
			});
			const outcome = await steerTeamLead({ childId, text: args.text }, {
				state: d.memory.state,
				gate: gateOfSteer(d.gate, steerId),
				...(d.decider === undefined ? {} : { decider: d.decider }),
				route: d.steering,
				harness,
				ports: d.ports,
				session: d.codingHarness.session,
				now: d.now,
				steerId,
				transcriptRef: (id) => d.memory.refs.get(id),
				...(post === undefined ? {} : { post }),
				start: d.restart,
				onDecided: (decided) => {
					decision = decided;
					d.observe({ kind: "steer_decided", childId, decision: decided });
				},
				// An unknown name has no session, so an item of it could never clear at Allow.
				...(d.memory.names.has(childId) ? { onBlocked: attentionOnBlocked({ harness, state: d.memory.state, notifier: d.notifier, steer: { text: args.text, now: d.now, steerId }, orchestratorId }) } : {}),
			});
			if (decision !== undefined && outcome === "sent") d.observe({ kind: "steer_sent", childId, actionHash: decision.actionHash });
			const late = behind ? " Its lead thread is behind: the post into it has not ended yet." : "";
			return { output: [{ type: "text" as const, text: resultText(outcome, decision, d.memory.names, childId) + late }], ...(outcome === "sent" ? {} : { details: REFUSED_DETAILS }) };
		},
	});
}
