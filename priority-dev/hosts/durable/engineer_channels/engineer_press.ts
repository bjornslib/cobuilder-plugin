import { type AttentionItem, closeAttention, findAttention } from "../attention_notification/attention_item.ts";
import { type BoardSteer, sendLeadSteer } from "../board_wake/lead_steers/send_lead_steer.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { pressHeldPost } from "../orchestrator_board/press_held_post.ts";
import { PRESS_RULE_ID } from "../steer_delivery/authorization_record.ts";
import { type SteerDeps, steerTeamLead } from "../steer_delivery/steer_team_lead_tool.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { closeHeldSteer, findHeldSteer } from "../waiting_lead/held_steer.ts";

export type PressDecision = "allow" | "deny";
export type PressOutcome = "sent" | "duplicate" | "stale" | "denied" | "unknown" | "error";

export { PRESS_RULE_ID };

/** The steer items that a press works on now, so a second press of one does nothing, whatever it decides. A held board post has its own claim. */
const pressing = new Set<string>();

const pressRequestId = (actionHash: string, decision: PressDecision) => `press:${actionHash}:${decision}`;

/**
 * The press of the engineer on one open attention item. "allow" sends the steer of the item to its team lead through `steerTeamLead`, with a gate
 * that allows it as the press of the engineer, so the stale-Reading check and the sent-once check still run. "deny" sends nothing.
 * A held board steer sends its stored line with neither check and no hour cap: the engineer allows this one post.
 * An Allow that sends starts a team lead with no process again, just before the send.
 * A sent, duplicate, or denied press closes the item and tells the orchestrator once. A stale Allow keeps the item open and tells nobody.
 * A failed restart or send gives "error": the item stays open, so a later press tries again, and nobody is told.
 * An action hash with no open item gives "unknown" and does nothing. An item with no team lead is a held board post.
 * A press that arrives while another works on the same steer item gives "duplicate".
 */
export async function pressItem(host: OversightHost, actionHash: string, decision: PressDecision): Promise<PressOutcome> {
	const item = await findAttention(host.harness, actionHash);
	if (item === undefined) return "unknown";
	if (item.childId === undefined) return pressHeldPost(host, actionHash, item.number as number, decision);
	if (pressing.has(actionHash)) return "duplicate";
	pressing.add(actionHash);
	try {
		return await pressSteer(host, actionHash, decision);
	} finally {
		pressing.delete(actionHash);
	}
}

async function pressSteer(host: OversightHost, actionHash: string, decision: PressDecision): Promise<PressOutcome> {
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
			return "error";
		}
		if (outcome === "stale") return "stale";
	}
	if (held === undefined) await closeAttention(host.harness, actionHash);
	else await closeHeldSteer(host.harness, actionHash);
	const told =
		decision === "allow"
			? `The engineer allowed attention item #${item.number} on the web page. The steer ${outcome === "sent" ? "went" : "had already gone"} to team lead ${item.childId}.`
			: `The engineer denied attention item #${item.number} on the web page. Nothing was sent to team lead ${item.childId}.`;
	await admitHostInput(host.harness, host.orchestratorId, told, pressRequestId(actionHash, decision));
	return outcome;
}

/** Sends the steer of an allowed item. The restart sits in the route, so a stale or already-sent steer starts nothing. A refused or failed send throws. */
async function sendAllowed(host: OversightHost, childId: string, item: AttentionItem, held: BoardSteer | undefined): Promise<"sent" | "duplicate" | "stale"> {
	const route: SteerDeps["route"] = {
		steer: async (id, text) => {
			await host.restartIfStopped(id);
			return host.steering.route.steer(id, text);
		},
	};
	if (held !== undefined) {
		if ((await sendLeadSteer(held, route)) === "refused") throw new Error(`The route refused the steer for team lead ${held.childId}`);
		return "sent";
	}
	const { actionHash, readingHash } = item;
	const call = { childId, text: item.text ?? "", followsD1: false, readingHash };
	const gate = () => ({ verdict: "ALLOW" as const, ruleId: PRESS_RULE_ID, actionHash, readingHash });
	const sent = await steerTeamLead(call, { ...host.steering, route, harness: host.harness, gate });
	return sent === "duplicate" || sent === "stale" ? sent : "sent";
}
