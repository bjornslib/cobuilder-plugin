import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { type GoalRef, setCostTarget } from "./goal_spend.ts";

export type CostTargetBody = { orchestratorId?: string; childId?: string; usd: number | null };

const ALLOWED_KEYS = new Set(["orchestratorId", "childId", "usd"]);

const bad = (error: string) => ({ status: 400, body: { error } });

const nonBlankString = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** Validate and save or clear (`usd: null`) a goal cost target from a `POST /api/cost-target` JSON body. */
export async function saveCostTarget(host: OversightHost, _storeFile: string, text: string): Promise<{ status: number; body: unknown }> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return bad("Invalid JSON body.");
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return bad("Body must be a JSON object.");
	const record = parsed as Record<string, unknown>;
	for (const key of Object.keys(record)) {
		if (!ALLOWED_KEYS.has(key)) return bad(`Unknown field: ${key}`);
	}
	if (!Object.hasOwn(record, "usd")) return bad("usd is required.");
	const { orchestratorId, childId, usd } = record;
	if (orchestratorId !== undefined && childId !== undefined) return bad("Provide orchestratorId or childId, not both.");
	if (orchestratorId !== undefined && !nonBlankString(orchestratorId)) return bad("orchestratorId must be a non-empty string.");
	if (childId !== undefined && !nonBlankString(childId)) return bad("childId must be a non-empty string.");
	if (usd !== null && (typeof usd !== "number" || !Number.isFinite(usd) || usd <= 0)) {
		return bad("usd must be a positive number or null.");
	}
	if (childId !== undefined) {
		if (!host.teamLeads().some((lead) => lead.childId === childId)) return bad(`unknown team lead: ${childId}`);
		const goal: GoalRef = { childId };
		await setCostTarget(host.harness, goal, usd);
		return { status: 200, body: { budget: usd, ...goal } };
	}
	const targetOrchestrator = orchestratorId ?? "root";
	if (targetOrchestrator !== "root" && targetOrchestrator !== host.orchestratorId) {
		return bad(`unknown orchestrator: ${targetOrchestrator}`);
	}
	const goal: GoalRef = { orchestratorId: targetOrchestrator };
	await setCostTarget(host.harness, goal, usd);
	return { status: 200, body: { budget: usd, ...goal } };
}
