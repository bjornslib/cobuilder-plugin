import { createHash } from "node:crypto";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, defineDoc, type Harness } from "@earendil-works/pi-durable";
import { findAttention, openAttentionItems, openCostTargetItem } from "../attention_notification/attention_item.ts";
import { closeItem, type Closing } from "../attention_notification/closed_item.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import { setLeadsNoRestart, teamLeadRecord } from "../team_lead_registry/team_lead_records.ts";
import { closeHeldSteer, findHeldSteer } from "../waiting_lead/held_steer.ts";
import { type GoalRef, goalSpend, setCostTarget, spendAllowed, targetKey } from "./goal_spend.ts";

const StoppedAtTarget = defineDoc<{ stopped: Record<string, true> }>({
	kind: "priority.cost_target_stopped",
	version: 1,
	scope: "session",
	initial: () => ({ stopped: {} }),
	checkpointWhen: () => false,
});

const STOP_REASON = "Stopped at cost target by the engineer.";

/** Deterministic attention action hash for a goal's `cost-target` item. */
export function costTargetActionHash(goal: GoalRef): string {
	return createHash("sha256").update(`cost-target:${targetKey(goal)}`).digest("hex");
}

/** Return the open `cost-target` attention item for `goal`, if any. */
export function findOpenCostTargetItem(host: OversightHost, goal: GoalRef) {
	return findAttention(host.harness, costTargetActionHash(goal));
}

/** True when `goal` was explicitly stopped at its cost target. */
export async function isGoalStopped(harness: Harness, goal: GoalRef): Promise<boolean> {
	const doc = await harness.snapshot(StoppedAtTarget, BACKGROUND_CONTEXT);
	return doc?.stopped[targetKey(goal)] === true;
}

async function markStopped(harness: Harness, goal: GoalRef, value: boolean): Promise<void> {
	const key = targetKey(goal);
	await harness.commit(async (tx) => {
		const doc = await tx.doc(StoppedAtTarget);
		if (value) doc.stopped[key] = true;
		else delete doc.stopped[key];
	}, BACKGROUND_CONTEXT);
}

async function goalOwner(host: OversightHost, goal: GoalRef): Promise<string> {
	if ("orchestratorId" in goal) return goal.orchestratorId === "root" ? host.orchestratorId : goal.orchestratorId;
	const lead = host.teamLeads().find((entry) => entry.childId === goal.childId) ?? (await teamLeadRecord(host.harness, goal.childId));
	return ownerOf(lead ?? {}, host.orchestratorId);
}

function leadsOfGoal(host: OversightHost, goal: GoalRef): string[] {
	if ("childId" in goal) return [goal.childId];
	const ownerId = goal.orchestratorId === "root" ? host.orchestratorId : goal.orchestratorId;
	return host.teamLeads().filter((lead) => ownerOf(lead, host.orchestratorId) === ownerId).map((lead) => lead.childId);
}

async function abortOrchestratorTurn(host: OversightHost, orchestratorId: string): Promise<void> {
	const conv = await host.harness.conversation(Number(orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	await conv?.abort(BACKGROUND_CONTEXT);
}

async function stopLeadsAndTimers(host: OversightHost, childIds: string[]): Promise<void> {
	for (const childId of childIds) {
		host.budgetControl?.cancelRecovery(childId);
		await host.budgetControl?.stopLead(childId);
	}
}

async function openCostTargetIfNeeded(host: OversightHost, goal: GoalRef): Promise<void> {
	const actionHash = costTargetActionHash(goal);
	const who = "childId" in goal ? `Team lead ${goal.childId}` : "Goal";
	const spend = await goalSpend(host, "", goal);
	const reason =
		spend.unknownPriceModels.length > 0
			? `Stopped at cost target: unknown model price for ${spend.unknownPriceModels.join(", ")}. Clear the target or stop the goal.`
			: "Spend reached the budget. Raise the target or stop the goal.";
	const orchestratorId = await goalOwner(host, goal);
	const item = await host.harness.commit(
		(tx) =>
			openCostTargetItem(tx, {
				actionHash,
				...("childId" in goal ? { childId: goal.childId } : {}),
				orchestratorId,
				text: `${who} reached its cost target.`,
				reason,
				time: host.steering.now(),
			}),
		BACKGROUND_CONTEXT,
	);
	if (item !== null) await host.budgetControl?.notifier.send(item);
}

/**
 * Enforce `goal`'s budget. Returns `"ok"` when allowed; otherwise aborts the orchestrator turn (for orchestrator goals),
 * stops affected leads without setting `noRestart`, cancels active recovery timers, opens one idempotent `cost-target`
 * item offering Raise and Stop, and returns `"stopped"`.
 */
export async function enforceGoalBudget(host: OversightHost, goal: GoalRef, options: { abortTurn?: boolean } = {}): Promise<"ok" | "stopped"> {
	const stopped = await isGoalStopped(host.harness, goal);
	if (!stopped && (await spendAllowed(host, goal))) return "ok";
	if ("orchestratorId" in goal && options.abortTurn !== false) await abortOrchestratorTurn(host, await goalOwner(host, goal));
	await stopLeadsAndTimers(host, leadsOfGoal(host, goal));
	if (!stopped) await openCostTargetIfNeeded(host, goal);
	return "stopped";
}

async function withdrawOpenItems(host: OversightHost, goal: GoalRef, closing: Closing): Promise<void> {
	const open = await openAttentionItems(host.harness, host.storage);
	const ownerId = await goalOwner(host, goal);
	const matching = "childId" in goal ? open.filter((item) => item.childId === goal.childId) : open.filter((item) => ownerOf(item, host.orchestratorId) === ownerId);
	for (const item of matching) {
		if ((await findHeldSteer(host.harness, item.actionHash)) !== undefined) await closeHeldSteer(host.harness, item.actionHash, closing);
		else await closeItem(host.harness, item.actionHash, closing);
	}
}

async function raiseOrClearCostTarget(host: OversightHost, goal: GoalRef, actionHash: string, itemNumber: number, newUsd: number | null | undefined): Promise<void> {
	if (newUsd !== null) {
		if (typeof newUsd !== "number" || !Number.isFinite(newUsd) || newUsd <= 0) return;
		const spend = await goalSpend(host, "", goal);
		if (newUsd <= spend.usd || spend.unknownPriceModels.length > 0) return;
	}
	await setCostTarget(host.harness, goal, newUsd);
	await markStopped(host.harness, goal, false);
	const answer = newUsd === null ? "Cost target cleared." : `Cost target raised to $${newUsd.toFixed(2)}.`;
	await closeItem(host.harness, actionHash, { reason: "allowed", by: "engineer", closedAt: host.steering.now(), answer });
	const text = "childId" in goal ? `The cost target of team lead ${goal.childId} changed. Check it.` : "Your cost target changed. Check each team lead.";
	await admitHostInput(host.harness, await goalOwner(host, goal), text, `cost-target:changed:${actionHash}#${itemNumber}`);
}

/** Handle the engineer's `"raise"` (or clear with `null`) or `"stop"` decision on an open `cost-target` attention item. */
export async function handleCostTargetPress(host: OversightHost, itemActionHash: string, decision: "raise" | "stop", newUsd?: number | null): Promise<void> {
	const item = await findAttention(host.harness, itemActionHash);
	if (item === undefined || item.kind !== "cost-target") return;
	const itemOwner = ownerOf(item, host.orchestratorId);
	const goal: GoalRef = item.childId !== undefined ? { childId: item.childId } : { orchestratorId: itemOwner === host.orchestratorId ? "root" : itemOwner };
	if (decision === "raise") return raiseOrClearCostTarget(host, goal, item.actionHash, item.number ?? 0, newUsd);
	const leads = leadsOfGoal(host, goal);
	for (const childId of leads) await host.budgetControl?.clearRecovery(childId);
	await stopLeadsAndTimers(host, leads);
	await setLeadsNoRestart(host.harness, leads, STOP_REASON);
	await markStopped(host.harness, goal, true);
	if ("orchestratorId" in goal) await abortOrchestratorTurn(host, await goalOwner(host, goal));
	await withdrawOpenItems(host, goal, { reason: "withdrawn", by: "engineer", closedAt: host.steering.now(), answer: "Goal stopped at cost target." });
}

/** Check whether `goal` (and its owning orchestrator goal when `goal` is a child lead) is allowed to execute; enforces stop when over budget. */
export async function guardGoalExecution(host: OversightHost, goal: GoalRef, options?: { abortTurn?: boolean }): Promise<boolean> {
	const ownerId = await goalOwner(host, goal);
	const ownerGoal: GoalRef = { orchestratorId: ownerId === host.orchestratorId ? "root" : ownerId };
	if ((await isGoalStopped(host.harness, ownerGoal)) || !(await spendAllowed(host, ownerGoal))) {
		await enforceGoalBudget(host, ownerGoal, options);
		return false;
	}
	if ("childId" in goal && ((await isGoalStopped(host.harness, goal)) || !(await spendAllowed(host, goal)))) {
		await enforceGoalBudget(host, goal, options);
		return false;
	}
	return true;
}
