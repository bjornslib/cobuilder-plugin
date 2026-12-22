import { closeAttention, findAttention } from "../attention_notification/attention_item.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { denyHeldPost } from "../orchestrator_board/held_post.ts";
import { steerTeamLead } from "../steer_delivery/steer_team_lead_tool.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";

export type PressDecision = "allow" | "deny";
export type PressOutcome = "sent" | "duplicate" | "stale" | "denied" | "unknown" | "error";

/** The rule id of the authorization record of a steer that the engineer allowed. */
export const PRESS_RULE_ID = "engineer-press";

const pressRequestId = (actionHash: string, decision: PressDecision) => `press:${actionHash}:${decision}`;

/** A press on a held board post. "deny" drops the post. "allow" cannot run it yet: it gives "error" and keeps the item open. */
async function pressBoardPost(host: OversightHost, actionHash: string, number: number | undefined, decision: PressDecision): Promise<PressOutcome> {
	if (decision === "allow") return "error";
	await denyHeldPost(host.harness, actionHash);
	await closeAttention(host.harness, actionHash);
	const told = `The engineer denied attention item #${number} on the web page. Nothing was posted on the board.`;
	await admitHostInput(host.harness, host.orchestratorId, told, pressRequestId(actionHash, decision));
	return "denied";
}

/**
 * The press of the engineer on one open attention item. "allow" sends the steer of the item to its team lead through `steerTeamLead`, with a gate
 * that allows it as the press of the engineer, so the stale-Reading check and the sent-once check still run. "deny" sends nothing.
 * A sent, duplicate, or denied press closes the item and tells the orchestrator once. A stale Allow keeps the item open and tells nobody.
 * An action hash with no open item gives "unknown" and does nothing. An item with no team lead is a held board post.
 */
export async function pressItem(host: OversightHost, actionHash: string, decision: PressDecision): Promise<PressOutcome> {
	const item = await findAttention(host.harness, actionHash);
	if (item === undefined) return "unknown";
	if (item.childId === undefined) return pressBoardPost(host, actionHash, item.number, decision);
	let outcome: PressOutcome = "denied";
	if (decision === "allow") {
		const call = { childId: item.childId, text: item.text ?? "", followsD1: false, readingHash: item.readingHash };
		const gate = () => ({ verdict: "ALLOW" as const, ruleId: PRESS_RULE_ID, actionHash, readingHash: item.readingHash });
		const sent = await steerTeamLead(call, { ...host.steering, harness: host.harness, gate });
		if (sent === "stale") return "stale";
		outcome = sent === "duplicate" ? "duplicate" : "sent";
	}
	await closeAttention(host.harness, actionHash);
	const told =
		decision === "allow"
			? `The engineer allowed attention item #${item.number} on the web page. The steer ${outcome === "sent" ? "went" : "had already gone"} to team lead ${item.childId}.`
			: `The engineer denied attention item #${item.number} on the web page. Nothing was sent to team lead ${item.childId}.`;
	await admitHostInput(host.harness, host.orchestratorId, told, pressRequestId(actionHash, decision));
	return outcome;
}
