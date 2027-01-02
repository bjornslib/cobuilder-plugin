import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness } from "@earendil-works/pi-durable";

export const ORCHESTRATOR_RECORD_KIND = "priority.orchestrators";

export type ClosedAs = "done" | "stopped by engineer" | "failed";

export type OrchestratorRecord = {
	orchestratorId: string;
	name: string;
	goal: string;
	grant: { repo?: string; secrets: string[] };
	startedBy: { kind: "card"; cardId: string } | { kind: "rule"; ruleId: string };
	orchestratorModel: string;
	teamLeadModel: string;
	costTargetUsd?: number;
	startedAt: number;
	nextCheck?: number;
	followedUpAt?: number;
	closedAs?: ClosedAs;
};

export type Owned = { orchestratorId?: string };

export const OrchestratorRecords = defineDoc<{ orchestrators: Record<string, OrchestratorRecord> }>({
	kind: ORCHESTRATOR_RECORD_KIND,
	version: 1,
	scope: "session",
	initial: () => ({ orchestrators: {} }),
	checkpointWhen: () => false,
});

/** Return the stored orchestrator record for `orchestratorId`, or undefined when absent. */
export async function orchestratorRecord(harness: Harness, orchestratorId: string): Promise<OrchestratorRecord | undefined> {
	return (await harness.snapshot(OrchestratorRecords, BACKGROUND_CONTEXT))?.orchestrators[orchestratorId];
}

/** Return the owning orchestrator id of a record, defaulting absent or undefined owners to `chiefId`. */
export function ownerOf(record: Owned, chiefId: string): string {
	return record.orchestratorId ?? chiefId;
}

/** List every open co-orchestrator record (`closedAs === undefined`) in start order. */
export async function openOrchestratorRecords(harness: Harness, chiefId: string): Promise<OrchestratorRecord[]> {
	const stored = (await harness.snapshot(OrchestratorRecords, BACKGROUND_CONTEXT))?.orchestrators ?? {};
	return Object.values(stored)
		.filter((record) => record.closedAs === undefined && record.orchestratorId !== chiefId)
		.toSorted((a, b) => a.startedAt - b.startedAt);
}

/** List the chief first followed by every open co-orchestrator record (`closedAs === undefined`). */
export async function openOrchestrators(harness: Harness, chiefId: string): Promise<{ id: string; name: string }[]> {
	const open = (await openOrchestratorRecords(harness, chiefId)).map((record) => ({ id: record.orchestratorId, name: record.name }));
	return [{ id: chiefId, name: "chief" }, ...open];
}

/** Map each open orchestrator id to its display name (`"chief"` for `chiefId`). */
export async function orchestratorNames(harness: Harness, chiefId: string): Promise<Map<string, string>> {
	return new Map((await openOrchestrators(harness, chiefId)).map(({ id, name }) => [id, name]));
}

/** Resolve the display name of a record's owner, defaulting absent owners to `"chief"`. */
export function ownerName(record: Owned, chiefId: string, names: ReadonlyMap<string, string>): string {
	const id = ownerOf(record, chiefId);
	return names.get(id) ?? (id === chiefId ? "chief" : id);
}
