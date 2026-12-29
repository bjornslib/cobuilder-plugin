// The tool `steer_team_lead` of the orchestrator: a lead by its name or its id, and the text.
import { createHash } from "node:crypto";
import { defineTool, type Harness } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import { attentionOnBlocked, type Notifier } from "../attention_notification/attention_notifier.ts";
import { ASK_REASON, isEscalation, openAsk } from "../attention_notification/open_ask.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { telegramInputOf } from "../goal_delivery/held_start.ts";
import type { GateDecision } from "../steer_gate/steer_gate.ts";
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
};

/** The id of the team lead that `named` names, by id or by name. An unknown one stays as it is, so the gate denies it. */
function leadIdOf(names: Memory["names"], named: string): string {
	if (names.has(named)) return named;
	return [...names].find(([, name]) => name === named)?.[0] ?? named;
}

/** The gate with an action hash of this steer alone, so identical held steers are apart. */
const gateOfSteer = (gate: SteerToolDeps["gate"], steerId: string): SteerToolDeps["gate"] => (call, state) => {
	const decision = gate(call, state);
	return { ...decision, actionHash: createHash("sha256").update(`${decision.actionHash} ${steerId}`).digest("hex") };
};

function resultText(outcome: SteerOutcome, decision: GateDecision | undefined, names: Memory["names"], childId: string): string {
	if (outcome !== "blocked" || decision === undefined) return STEER_RESULT[outcome];
	const unknown = names.has(childId) ? "" : ` The team leads are: ${[...names.values()].join(", ")}.`;
	return `${STEER_RESULT.blocked} The verdict is ${decision.verdict}, by the rule ${decision.ruleId}.${unknown}`;
}

/** Open the question item of a steer that is an escalation. */
async function askInstead(d: SteerToolDeps, childId: string, text: string, source: string, from: string | undefined) {
	const known = d.memory.names.has(childId) ? { childId } : {};
	const ask = { kind: "question" as const, ...known, source, text, reason: ASK_REASON, ...(from === undefined ? {} : { from }) };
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
			const childId = leadIdOf(d.memory.names, args.childId);
			const steerId = String(api.taskId);
			if (isEscalation(args.text)) return askInstead(d, childId, args.text, `steer:${steerId}`, await telegramInputOf(d.harness(), api.conversationId, context));
			const harness = d.harness();
			let decision: GateDecision | undefined;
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
				...(d.post === undefined ? {} : { post: d.post }),
				start: d.restart,
				onDecided: (decided) => {
					decision = decided;
					d.observe({ kind: "steer_decided", childId, decision: decided });
				},
				onBlocked: attentionOnBlocked({ harness, state: d.memory.state, notifier: d.notifier, steer: { text: args.text, now: d.now, steerId } }),
			});
			if (decision !== undefined && outcome === "sent") d.observe({ kind: "steer_sent", childId, actionHash: decision.actionHash });
			return { output: [{ type: "text" as const, text: resultText(outcome, decision, d.memory.names, childId) }], ...(outcome === "sent" ? {} : { details: REFUSED_DETAILS }) };
		},
	});
}
