import type { Harness } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { actionKindOf, steerGate, type GateDecision, type OrchestratorState, type SteerCall } from "../steer_gate/steer_gate.ts";
import type { DeciderDeps } from "../decider_call/decider_call.ts";
import { resolveDecider } from "../decider_call/steer_decider.ts";
import type { TeamLeadRoute, TranscriptRef } from "../stop_delivery/team_lead_route.ts";
import { findAuthorizationRecord, markSent, writeAuthorizationRecord, type AuthorizationRecord } from "./authorization_record.ts";
import { roleLine, steerWasSent } from "./steer_sent_once.ts";

export type SteerOutcome = "sent" | "blocked" | "duplicate";

export type SteerDeps = {
	/** The state of the orchestrator, read now, for the gate. */
	state(): OrchestratorState;
	/** The route of the team lead. The tool calls only `steer`. */
	route: Pick<TeamLeadRoute, "steer">;
	/** The Durable harness of the host. The tool writes the authorization record into its store. */
	harness: Harness;
	/** Reads the session file on the machine of the team lead. */
	ports: ProcessPort;
	/** The coding harness that reads a session file. Omitted: `piSession`. */
	session?: SessionReader;
	/** The clock, in milliseconds. It gives `at` and `sentAt` of the record. */
	now(): number;
	/** The id of this steer, from the id of its tool call. A rerun of one call has the same id. The line of the host above the text holds it. */
	steerId: string;
	/** Where the session file of the team lead sits. It is known with no Reading. */
	transcriptRef(childId: string): TranscriptRef | undefined;
	/** Posts the steer into the lead thread, once for each steer id, and names the thread. Undefined: the post has not ended yet. Omitted: no post. */
	post?(childId: string, text: string, steerId: string): Promise<{ threadId: string } | undefined>;
	/** Starts the team lead when its process does not run. Omitted: nothing is started. */
	start?(childId: string): Promise<unknown>;
	/** The gate that decides the steer. Omitted: `steerGate`, which calls evaluate. A spike that needs another rule list gives its own. */
	gate?(call: SteerCall, state: OrchestratorState): GateDecision;
	/** What the tool needs to ask the decider of a DECIDE rule. Omitted: such a steer stays ASK and no call is made. The press of the engineer never calls it. */
	decider?: Pick<DeciderDeps, "fetch" | "env">;
	/** Called once with the decision that the tool acts on: the decision of the gate, or, for a DECIDE rule, the decision after the decider answered. */
	onDecided?(decision: GateDecision): void;
	/** Called once with the decision when the gate says ASK or DENY. Epic E6 opens the attention item here. */
	onBlocked?(decision: GateDecision, childId: string): void | Promise<void>;
	/** Return false when the goal reached its budget and no steer may be sent. */
	allow?(childId: string): Promise<boolean>;
};

async function decide(call: SteerCall, state: OrchestratorState, deps: SteerDeps): Promise<GateDecision> {
	const gated = (deps.gate ?? steerGate)(call, state);
	// A DECIDE decision with no `deps.decider` stays ASK with no call: a host that gives no fetch and no env cannot ask a decider.
	if (gated.decider === undefined || deps.decider === undefined) return gated;
	return resolveDecider(gated, call, state.newestReadings[call.childId], { ...deps.decider, now: deps.now });
}

async function startedLead(childId: string, deps: SteerDeps): Promise<void> {
	try {
		await deps.start?.(childId);
	} catch (error) {
		throw new Error(`Team lead ${childId} did not start, so nothing was sent: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
	}
}

async function wasSent(childId: string, deps: SteerDeps): Promise<boolean> {
	const ref = deps.transcriptRef(childId);
	if (ref === undefined) throw new Error(`No transcript ref for team lead ${childId}`);
	return steerWasSent(deps.ports, ref, deps.steerId, deps.session ?? piSession);
}

/**
 * Post, start, and send one allowed steer. Only a `retry` of a pending record looks into the session file: a first run has sent nothing, and
 * a lead in its first run can have no session file yet.
 */
async function deliver({ childId, text }: SteerCall, record: AuthorizationRecord, retry: boolean, deps: SteerDeps): Promise<SteerOutcome> {
	const posted = await deps.post?.(childId, text, deps.steerId);
	if (retry && (await wasSent(childId, deps))) {
		await markSent(deps.harness, record, deps.now());
		return "duplicate";
	}
	await startedLead(childId, deps);
	if ((await deps.route.steer(childId, roleLine(deps.steerId, posted?.threadId) + text)) === "refused") {
		throw new Error(`The route refused the steer for team lead ${childId}`);
	}
	await markSent(deps.harness, record, deps.now());
	return "sent";
}

/**
 * Send one steer to a team lead, only when the steer gate says ALLOW. The order on ALLOW is fixed:
 * write the authorization record (`sentAt` null), post into the lead thread, look in the session file for a steer that an earlier run of
 * this call sent, start a stopped lead, send through the route, and set `sentAt`.
 * ASK and DENY send nothing and write nothing. A failed start or send throws and leaves the record pending, so the report lists the steer.
 */
export async function steerTeamLead(call: SteerCall, deps: SteerDeps): Promise<SteerOutcome> {
	const earlier = await findAuthorizationRecord(deps.harness, deps.steerId);
	if (earlier !== undefined && earlier.sentAt !== null && earlier.lostAt === undefined) return "duplicate";
	if (deps.allow !== undefined && !(await deps.allow(call.childId))) return "blocked";
	const state = deps.state();
	const decision = await decide(call, state, deps);
	deps.onDecided?.(decision);
	if (decision.verdict !== "ALLOW") {
		await deps.onBlocked?.(decision, call.childId);
		return "blocked";
	}
	const record: AuthorizationRecord = earlier ?? {
		childId: call.childId,
		steerId: deps.steerId,
		actionHash: decision.actionHash,
		readingHash: decision.readingHash,
		followsD1: actionKindOf(call, state.newestReadings[call.childId]) === "continue",
		ruleId: decision.ruleId,
		at: deps.now(),
		sentAt: null,
		text: call.text,
		...(decision.decidedBy === undefined ? {} : { decidedBy: decision.decidedBy }),
	};
	if (earlier === undefined) await writeAuthorizationRecord(deps.harness, record);
	return deliver(call, record, earlier !== undefined, deps);
}
