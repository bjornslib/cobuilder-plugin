import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type AttentionItem, findAttention, isAsk } from "../attention_notification/attention_item.ts";
import { closeItem, type Closing } from "../attention_notification/closed_item.ts";
import { pressing } from "../attention_notification/later_facts.ts";
import { addBoardSend } from "../board_wake/board_sends.ts";
import { type BoardSteer, sendLeadSteer } from "../board_wake/lead_steers/send_lead_steer.ts";
import { endTeamLead } from "../attention_notification/process_exit.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { guardGoalExecution, handleCostTargetPress } from "../cost_target/stop_at_target.ts";
import { pressHeldStart } from "../goal_delivery/held_start.ts";
import { ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import { pressHeldPost } from "../orchestrator_board/press_held_post.ts";
import { PRESS_RULE_ID } from "../steer_delivery/authorization_record.ts";
import { type SteerDeps, steerTeamLead } from "../steer_delivery/steer_team_lead_tool.ts";
import { NoRestartError } from "../stop_delivery/team_lead_route.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { closeHeldSteer, findHeldSteer } from "../waiting_lead/held_steer.ts";
import { waitingLeadsIn } from "../waiting_lead/waiting_state.ts";

export type PressDecision = "allow" | "deny" | "raise" | "stop";
export type PressOutcome = "sent" | "duplicate" | "denied" | "unknown" | "error" | "raised" | "stopped";

export { PRESS_RULE_ID };

const pressRequestId = (actionHash: string, decision: PressDecision) => `press:${actionHash}:${decision}`;

/**
 * The press of the engineer on one open attention item. "allow" sends the steer of the item to its team lead through `steerTeamLead`, with a gate
 * that allows it as the press of the engineer, so the sent-once check still runs. "deny" sends nothing.
 * A held board steer sends its stored line with no check: the engineer allows this one post.
 * An Allow that sends starts a team lead with no process again, just before the send.
 * A sent, duplicate, or denied press closes the item and tells the orchestrator once.
 * A failed restart or send gives "error": the item stays open, so a later press tries again, and nobody is told.
 * When the team lead never starts again, `onRefused` also gets the reason.
 * An action hash with no open item gives "unknown" and does nothing. A grant item is a held start. A question item has no Allow, and "deny" dismisses it.
 * Another item with no team lead is a held board post.
 * A press that arrives while another works on the same steer item gives "duplicate". A held board post has its own claim.
 */
async function pressCostTarget(host: OversightHost, actionHash: string, decision: PressDecision, onRefused?: (reason: string) => void, newUsd?: number | null): Promise<PressOutcome> {
	if (decision === "stop") {
		await handleCostTargetPress(host, actionHash, "stop");
		return "stopped";
	}
	if (decision !== "raise") return "unknown";
	await handleCostTargetPress(host, actionHash, "raise", newUsd);
	const stillOpen = await findAttention(host.harness, actionHash);
	if (stillOpen === undefined) return "raised";
	onRefused?.("New cost target must exceed current spend (or be null to clear).");
	return "error";
}

async function allowAllowed(host: OversightHost, childId: string | undefined, onRefused?: (reason: string) => void, itemOrchestratorId?: string): Promise<boolean> {
	const goal = childId !== undefined ? { childId } : { orchestratorId: itemOrchestratorId ?? "root" };
	if (await guardGoalExecution(host, goal)) return true;
	onRefused?.("Goal reached its cost target.");
	return false;
}

export async function pressItem(host: OversightHost, actionHash: string, decision: PressDecision, onRefused?: (reason: string) => void, newUsd?: number | null): Promise<PressOutcome> {
	const item = await findAttention(host.harness, actionHash);
	if (item === undefined) return "unknown";
	if (item.kind === "cost-target") return pressCostTarget(host, actionHash, decision, onRefused, newUsd);
	if (decision === "raise" || decision === "stop") return "unknown";
	if (item.kind === "grant") {
		if (decision === "allow" && !(await allowAllowed(host, item.childId, onRefused, item.orchestratorId))) return "error";
		return pressHeldStart(host, actionHash, decision);
	}
	if (isAsk(item) || item.kind === "secret-push-blocked") return decision === "deny" ? dismiss(host, actionHash) : "unknown";
	if (item.childId === undefined) {
		if (decision === "allow" && !(await allowAllowed(host, undefined, onRefused, item.orchestratorId))) return "error";
		return pressHeldPost(host, actionHash, item.number as number, decision);
	}
	if (pressing.has(actionHash)) return "duplicate";
	pressing.add(actionHash);
	try {
		if (decision === "allow" && !(await allowAllowed(host, item.childId, onRefused))) return "error";
		return await pressSteer(host, actionHash, decision, onRefused);
	} finally {
		pressing.delete(actionHash);
	}
}

/** Close a question item with no answer, and tell the orchestrator once. */
async function dismiss(host: OversightHost, actionHash: string): Promise<PressOutcome> {
	if (pressing.has(actionHash)) return "duplicate";
	pressing.add(actionHash);
	try {
		const item = await findAttention(host.harness, actionHash);
		if (item === undefined) return "unknown";
		const ended = item.kind === "process-exit";
		if (ended) await endTeamLead(host, item, host.steering.now());
		else await closeItem(host.harness, actionHash, { reason: "denied", by: "engineer", closedAt: host.steering.now(), answer: "Dismissed with no answer." });
		const rest = ended ? ` Team lead ${item.childId} has ended, so each of its open items is closed.` : "";
		await admitHostInput(host.harness, ownerOf(item, host.orchestratorId), `The engineer dismissed attention item #${item.number} on the web page with no answer.${rest}`, pressRequestId(actionHash, "deny"));
		return "denied";
	} finally {
		pressing.delete(actionHash);
	}
}

async function pressSteer(host: OversightHost, actionHash: string, decision: PressDecision, onRefused?: (reason: string) => void): Promise<PressOutcome> {
	// The steer first: a stop can close a held wake between the two reads, and then no item is left.
	const held = await findHeldSteer(host.harness, actionHash);
	// Read again: a press or a stop since the read above can have closed the item.
	const item = await findAttention(host.harness, actionHash);
	if (item?.childId === undefined) return "unknown";
	let outcome: PressOutcome = "denied";
	if (decision === "allow") {
		try {
			outcome = await sendAllowed(host, item.childId, item, held);
		} catch (error) {
			console.error(`The press on attention item #${item.number} failed:`, host.redact(String(error)));
			// The steer wraps the error of a start, and a held line does not.
			const refusal = [error, (error as Error).cause].find((one) => one instanceof NoRestartError);
			if (refusal !== undefined) onRefused?.(refusal.message);
			return "error";
		}
	}
	if (held !== undefined && outcome === "sent") await recordBoardSteer(host, held);
	const closing = await closingOf(host, item, held, decision, outcome);
	if (held === undefined) await closeItem(host.harness, actionHash, closing);
	else await closeHeldSteer(host.harness, actionHash, closing);
	const told =
		decision === "allow"
			? `The engineer allowed attention item #${item.number} on the web page. The steer ${outcome === "sent" ? "went" : "had already gone"} to team lead ${item.childId}.`
			: `The engineer denied attention item #${item.number} on the web page. Nothing was sent to team lead ${item.childId}.`;
	await admitHostInput(host.harness, ownerOf(item, host.orchestratorId), told, pressRequestId(actionHash, decision));
	return outcome;
}

const recordBoardSteer = (host: OversightHost, held: BoardSteer) =>
	host.harness.commit((tx) => addBoardSend(tx, { at: host.steering.now(), kind: "board-steer", by: "engineer", childId: held.childId, text: held.text }), BACKGROUND_CONTEXT);

/** How the record of a pressed item says that it closed. A Deny of a gate item whose Reading is old is "overtaken". */
async function closingOf(host: OversightHost, item: AttentionItem, held: BoardSteer | undefined, decision: PressDecision, outcome: PressOutcome): Promise<Closing> {
	const closed = { by: "engineer" as const, closedAt: host.steering.now() };
	if (decision === "allow") return { ...closed, reason: "allowed", answer: outcome === "sent" ? "The steer went to the team lead." : "The steer had already gone to the team lead." };
	const old = held === undefined && (await readingIsOld(host, item));
	return { ...closed, reason: old ? "overtaken" : "denied", answer: "Nothing was sent." };
}

/**
 * Whether the team lead of a gate item stopped again since the item opened. It reads the stored state of the lead, which holds a newer stop
 * also while that stop is unread, and after a restart.
 */
function readingIsOld(host: OversightHost, item: AttentionItem): Promise<boolean> {
	return host.harness.commit(async (tx) => {
		const lead = (await waitingLeadsIn(tx))[item.childId!];
		if (lead === undefined) return false;
		const replaced = item.readingHash !== "" && lead.child?.readingHash !== item.readingHash;
		return replaced || (lead.stoppedAt ?? 0) > (item.time ?? Number.POSITIVE_INFINITY);
	}, BACKGROUND_CONTEXT);
}

/** Sends the steer of an allowed item. A steer that the lead already has starts nothing. A failed start or send throws. */
async function sendAllowed(host: OversightHost, childId: string, item: AttentionItem, held: BoardSteer | undefined): Promise<"sent" | "duplicate"> {
	if (held !== undefined) {
		const route: SteerDeps["route"] = {
			steer: async (id, text) => {
				await host.restartIfStopped(id);
				return host.steering.route.steer(id, text);
			},
		};
		if ((await sendLeadSteer(held, route)) === "refused") throw new Error(`The route refused the steer for team lead ${held.childId}`);
		return "sent";
	}
	const { actionHash, readingHash } = item;
	const gate = () => ({ verdict: "ALLOW" as const, ruleId: PRESS_RULE_ID, actionHash, readingHash });
	// An item of an older store names no steer id.
	const sent = await steerTeamLead({ childId, text: item.text ?? "" }, { ...host.steering, harness: host.harness, steerId: item.steerId ?? actionHash, gate });
	return sent === "duplicate" ? sent : "sent";
}
