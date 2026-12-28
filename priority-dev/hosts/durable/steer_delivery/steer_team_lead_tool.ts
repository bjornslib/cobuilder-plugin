import type { Harness } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { steerGate, type GateDecision, type OrchestratorState, type SteerCall } from "../steer_gate/steer_gate.ts";
import type { DeciderDeps } from "../decider_call/decider_call.ts";
import { resolveDecider } from "../decider_call/steer_decider.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { findAuthorizationRecord, markSent, retireAuthorizationRecord, writeAuthorizationRecord, type AuthorizationRecord } from "./authorization_record.ts";
import { steerWasSent } from "./steer_sent_once.ts";

export type SteerOutcome = "sent" | "stale" | "blocked" | "duplicate";

export type SteerDeps = {
	/** The state of the orchestrator, read now. The tool reads it for the gate, and again just before the send. */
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
	/** The gate that decides the steer. Omitted: `steerGate`, which calls evaluate. A spike that needs another rule list gives its own. */
	gate?(call: SteerCall, state: OrchestratorState): GateDecision;
	/** What the tool needs to ask the decider of a DECIDE rule. Omitted: such a steer stays ASK and no call is made. The press of the engineer never calls it. */
	decider?: Pick<DeciderDeps, "fetch" | "env">;
	/** Called once with the decision that the tool acts on: the decision of the gate, or, for a DECIDE rule, the decision after the decider answered. */
	onDecided?(decision: GateDecision): void;
	/** Called once with the decision when the gate says ASK or DENY. Epic E6 opens the attention item here. */
	onBlocked?(decision: GateDecision, childId: string): void | Promise<void>;
};

/**
 * Send one steer to a team lead, only when the steer gate says ALLOW. The order on ALLOW is fixed:
 * write the authorization record (`sentAt` null), check that the newest Reading is still the one the gate saw, look in the session file
 * for a steer that an earlier run sent, send through the route, and set `sentAt`.
 * ASK and DENY send nothing and write nothing. A refused or failed send throws and leaves the record pending, so the report lists the steer.
 */
export async function steerTeamLead(call: SteerCall, deps: SteerDeps): Promise<SteerOutcome> {
	const state = deps.state();
	const gated = (deps.gate ?? steerGate)(call, state);
	// A DECIDE decision with no `deps.decider` stays ASK with no call: a host that gives no fetch and no env cannot ask a decider.
	const decision =
		gated.decider === undefined || deps.decider === undefined ? gated : await resolveDecider(gated, call, state.newestReadings[call.childId], { ...deps.decider, now: deps.now });
	deps.onDecided?.(decision);
	if (decision.verdict !== "ALLOW") {
		await deps.onBlocked?.(decision, call.childId);
		return "blocked";
	}
	const existing = await findAuthorizationRecord(deps.harness, decision.actionHash);
	if (existing?.sentAt !== undefined && existing.sentAt !== null) return "duplicate";
	const record: AuthorizationRecord = {
		childId: call.childId,
		actionHash: decision.actionHash,
		readingHash: decision.readingHash,
		followsD1: call.followsD1,
		ruleId: decision.ruleId,
		at: existing?.at ?? deps.now(),
		sentAt: null,
		...(decision.decidedBy === undefined ? {} : { decidedBy: decision.decidedBy }),
	};
	if (existing === undefined) await writeAuthorizationRecord(deps.harness, record);

	const newest = deps.state().newestReadings[call.childId];
	if (newest === undefined || newest.readingHash !== decision.readingHash) {
		await retireAuthorizationRecord(deps.harness, decision.actionHash);
		return "stale";
	}
		if (await steerWasSent(deps.ports, newest.transcriptRef, newest.leafId, call.text, deps.session ?? piSession)) {
		await markSent(deps.harness, record, deps.now());
		return "duplicate";
	}
	if ((await deps.route.steer(call.childId, call.text)) === "refused") throw new Error(`The route refused the steer for team lead ${call.childId}`);
	await markSent(deps.harness, record, deps.now());
	return "sent";
}
