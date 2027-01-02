import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, defineDoc, type Harness, UsageDoc } from "@earendil-works/pi-durable";
import { ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import type { LeadStats } from "../stop_delivery/team_lead_route.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { leadModel } from "../team_lead_registry/team_lead_records.ts";

export type GoalRef = { orchestratorId: string } | { childId: string };
export type Spend = { usd: number; uncounted: string[]; unknownPriceModels: string[] };

export const COST_TARGETS_KIND = "priority.cost_targets";
export const LEAD_MAX_COST_KIND = "priority.lead_max_cost";
export const UNCOUNTED_SOURCES = ["stop reader", "workspace inspector", "policy decider"] as const;

const CostTargets = defineDoc<{ targets: Record<string, number> }>({
	kind: COST_TARGETS_KIND,
	version: 1,
	scope: "session",
	initial: () => ({ targets: {} }),
	checkpointWhen: () => false,
});

const LeadMaxCost = defineDoc<{ costs: Record<string, number> }>({
	kind: LEAD_MAX_COST_KIND,
	version: 1,
	scope: "session",
	initial: () => ({ costs: {} }),
	checkpointWhen: () => false,
});

/** Map a goal reference to its key in `priority.cost_targets`. */
export function targetKey(goal: GoalRef): string {
	return "childId" in goal ? `child:${goal.childId}` : goal.orchestratorId === "root" ? "root" : goal.orchestratorId;
}

/** Read the saved dollar budget for `goal`, or null when none is set. */
export async function costTargetOf(harness: Harness, goal: GoalRef): Promise<number | null> {
	const targets = (await harness.snapshot(CostTargets, BACKGROUND_CONTEXT))?.targets;
	const key = targetKey(goal);
	return targets !== undefined && Object.hasOwn(targets, key) ? targets[key]! : null;
}

/** Persist or clear (`usd: null`) the dollar budget for `goal`. */
export async function setCostTarget(harness: Harness, goal: GoalRef, usd: number | null): Promise<void> {
	const key = targetKey(goal);
	await harness.commit(async (tx) => {
		const doc = await tx.doc(CostTargets);
		if (usd === null) delete doc.targets[key];
		else doc.targets[key] = usd;
	}, BACKGROUND_CONTEXT);
}

/** Persist the high-water mark cost for `childId` so downward session edits or restarts cannot lower spend. */
export async function recordLeadMaxCost(harness: Harness, childId: string, cost: number): Promise<void> {
	if (!Number.isFinite(cost) || cost < 0) return;
	const existing = (await harness.snapshot(LeadMaxCost, BACKGROUND_CONTEXT))?.costs;
	const stored = existing !== undefined && Object.hasOwn(existing, childId) ? existing[childId] : undefined;
	if (stored !== undefined && cost <= stored) return;
	await harness.commit(async (tx) => {
		const doc = await tx.doc(LeadMaxCost);
		const prev = Object.hasOwn(doc.costs, childId) ? doc.costs[childId] : undefined;
		if (prev === undefined || cost > prev) doc.costs[childId] = cost;
	}, BACKGROUND_CONTEXT);
}

async function orchestratorSpend(host: OversightHost, orchestratorId: string): Promise<{ usd: number; unknown: string[] }> {
	const isRoot = orchestratorId === "root" || orchestratorId === host.orchestratorId;
	const parsed = Number(orchestratorId);
	const convNum = isRoot ? Number(host.orchestratorId) : Number.isInteger(parsed) && parsed > 0 ? parsed : null;
	if (convNum === null) return { usd: 0, unknown: [] };
	const usage = await host.harness.snapshot(UsageDoc, convNum as ConversationId, BACKGROUND_CONTEXT);
	if (usage === undefined) return { usd: 0, unknown: [] };
	let usd = 0;
	const unknown: string[] = [];
	for (const [modelKey, entry] of Object.entries(usage.models)) {
		const cost = entry.cost?.total ?? 0;
		const tokens = entry.totalTokens || (entry.input ?? 0) + (entry.output ?? 0) + (entry.cacheRead ?? 0) + (entry.cacheWrite ?? 0);
		usd += cost;
		if (tokens > 0 && cost <= 0 && !modelKey.startsWith("faux/")) unknown.push(modelKey);
	}
	for (const entry of Object.values(usage.tools)) usd += entry.cost?.total ?? 0;
	return { usd, unknown };
}

async function singleLeadSpend(host: OversightHost, childId: string, storedMax: number | undefined, stats: LeadStats | undefined): Promise<{ usd: number; unknown?: string }> {
	const currentCost = stats?.cost;
	const validCost = typeof currentCost === "number" && Number.isFinite(currentCost) ? currentCost : undefined;
	if (validCost !== undefined && (storedMax === undefined || validCost > storedMax)) {
		await recordLeadMaxCost(host.harness, childId, validCost);
	}
	const usd = Math.max(storedMax ?? 0, validCost ?? 0);
	const unpriced = stats !== undefined && (stats.percent ?? 0) > 0 && (stats.cost === null || stats.cost <= 0);
	if (!unpriced) return { usd };
	const model = (await leadModel(host.harness, childId)) ?? childId;
	return { usd, unknown: model };
}

/** Total tracked spend for `goal`, uncounted background sources, and any models with tokens but no price. */
export async function goalSpend(host: OversightHost, _storeFile: string, goal: GoalRef): Promise<Spend> {
	const storedCosts = (await host.harness.snapshot(LeadMaxCost, BACKGROUND_CONTEXT))?.costs ?? {};
	const leads = host.teamLeads();
	if ("childId" in goal) {
		const lead = leads.find((entry) => entry.childId === goal.childId);
		const stored = Object.hasOwn(storedCosts, goal.childId) ? storedCosts[goal.childId] : undefined;
		const one = await singleLeadSpend(host, goal.childId, stored, lead?.figures);
		return { usd: one.usd, uncounted: [...UNCOUNTED_SOURCES], unknownPriceModels: one.unknown === undefined ? [] : [one.unknown] };
	}
	const orch = await orchestratorSpend(host, goal.orchestratorId);
	let usd = orch.usd;
	const unknown = [...orch.unknown];
	const targetOwner = goal.orchestratorId === "root" ? host.orchestratorId : goal.orchestratorId;
	for (const lead of leads.filter((entry) => ownerOf(entry, host.orchestratorId) === targetOwner)) {
		const stored = Object.hasOwn(storedCosts, lead.childId) ? storedCosts[lead.childId] : undefined;
		const one = await singleLeadSpend(host, lead.childId, stored, lead.figures);
		usd += one.usd;
		if (one.unknown !== undefined) unknown.push(one.unknown);
	}
	return { usd, uncounted: [...UNCOUNTED_SOURCES], unknownPriceModels: [...new Set(unknown)] };
}

/** True when `goal` has no budget, or when spend is below budget and no unpriced tokens were recorded. */
export async function spendAllowed(host: OversightHost, goal: GoalRef): Promise<boolean> {
	const budget = await costTargetOf(host.harness, goal);
	if (budget === null) return true;
	const spend = await goalSpend(host, "", goal);
	return spend.usd < budget && spend.unknownPriceModels.length === 0;
}
