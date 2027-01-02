import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { CheckResult } from "../done_check/done_check.ts";
import type { TeamLeadRecord, TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";

/** One record of each team lead that the host started, so that a later host run knows it again. */
const TeamLeadRecords = defineDoc<{ leads: Record<string, TeamLeadRecord> }>({
	kind: "priority.team_lead_records",
	version: 1,
	scope: "session",
	initial: () => ({ leads: {} }),
	checkpointWhen: () => false,
});

export async function saveTeamLeadRecord(harness: Harness, record: TeamLeadRecord): Promise<void> {
	await harness.commit(async (tx) => {
		(await tx.doc(TeamLeadRecords)).leads[record.childId] = record;
	}, BACKGROUND_CONTEXT);
}

/** Return the stored record for `childId`, or undefined when unknown. */
export async function teamLeadRecord(harness: Harness, childId: string): Promise<Readonly<TeamLeadRecord> | undefined> {
	return (await harness.snapshot(TeamLeadRecords, BACKGROUND_CONTEXT))?.leads[childId];
}

/** Return the stored `orchestratorId` for `childId` inside an active transaction, or undefined. */
export async function leadOrchestratorIn(tx: Transaction, childId: string): Promise<string | undefined> {
	return (await tx.doc(TeamLeadRecords)).leads[childId]?.orchestratorId;
}

/** Return all stored team lead records, ordered by `startedAt`. */
export async function allTeamLeadRecords(harness: Harness): Promise<TeamLeadRecord[]> {
	const stored = (await harness.snapshot(TeamLeadRecords, BACKGROUND_CONTEXT))?.leads ?? {};
	return Object.values(stored).toSorted((a, b) => a.startedAt - b.startedAt);
}

/** Record when a team lead was cleanly taken down, without setting `noRestart`. */
export async function markLeadStopped(harness: Harness, childId: string, at: number): Promise<void> {
	await harness.commit(async (tx) => {
		const record = (await tx.doc(TeamLeadRecords)).leads[childId];
		if (record !== undefined) record.stoppedAt = at;
	}, BACKGROUND_CONTEXT);
}

/** The `noRestart` reason of a stored team lead, or undefined when it may restart. */
export async function noRestartOf(harness: Harness, childId: string): Promise<string | undefined> {
	return (await harness.snapshot(TeamLeadRecords, BACKGROUND_CONTEXT))?.leads[childId]?.noRestart;
}

/** Mark `childIds` as permanently stopped so no later steer or restart can start them again. */
export async function setLeadsNoRestart(harness: Harness, childIds: string[], reason: string): Promise<void> {
	if (childIds.length === 0) return;
	await harness.commit(async (tx) => {
		const { leads } = await tx.doc(TeamLeadRecords);
		for (const childId of childIds) {
			const record = leads[childId];
			if (record !== undefined) record.noRestart = reason;
		}
	}, BACKGROUND_CONTEXT);
}

/** The model that a stored team lead runs on, or undefined when its record names none. */
export async function leadModel(harness: Harness, childId: string): Promise<string | undefined> {
	return (await harness.snapshot(TeamLeadRecords, BACKGROUND_CONTEXT))?.leads[childId]?.model;
}

/** The ordered models configured for a stored team lead, or undefined when its record names none. */
export async function leadModels(harness: Harness, childId: string): Promise<string[] | undefined> {
	return (await harness.snapshot(TeamLeadRecords, BACKGROUND_CONTEXT))?.leads[childId]?.models;
}

/** Keep the model that a team lead changed to, so that a later host run starts it on that one. */
export async function saveLeadModel(harness: Harness, childId: string, model: string): Promise<void> {
	await harness.commit(async (tx) => {
		const record = (await tx.doc(TeamLeadRecords)).leads[childId];
		if (record !== undefined) record.model = model;
	}, BACKGROUND_CONTEXT);
}

/** Keep the newest check of the job of one team lead in its record. */
export async function saveCheckResult(harness: Harness, childId: string, result: CheckResult): Promise<void> {
	await harness.commit(async (tx) => {
		const record = (await tx.doc(TeamLeadRecords)).leads[childId];
		if (record !== undefined) record.checkResult = result;
	}, BACKGROUND_CONTEXT);
}

/** Keep in the record of one team lead whether its newest stop gave its silent stop item. */
export async function saveSilentReported(harness: Harness, childId: string, reported: boolean): Promise<void> {
	await harness.commit(async (tx) => {
		const record = (await tx.doc(TeamLeadRecords)).leads[childId];
		if (record !== undefined && (record.silentReported ?? false) !== reported) record.silentReported = reported;
	}, BACKGROUND_CONTEXT);
}

/** The team leads whose newest stop gave its silent stop item. */
export async function reportedSilent(harness: Harness): Promise<Set<string>> {
	const stored = (await harness.snapshot(TeamLeadRecords, BACKGROUND_CONTEXT))?.leads ?? {};
	return new Set(Object.values(stored).flatMap((record) => (record.silentReported === true ? record.childId : [])));
}

/** What the reset of an older record dropped. `repoJob`: the team lead also never starts again. */
export type GrantReset = { childId: string; secrets: string[]; repoJob: boolean };

const OLD_REPO_JOB = "This repo job is from before the grant rule, so it does not start again. Start a new team lead for the work.";

/** An older record under the grant rule: no secret, no writable folder, and for a repo job the reason why it never starts. */
function underGrantRule({ writable = [], ...record }: TeamLeadRecord): TeamLeadRecord {
	return { ...record, secrets: [], grantRule: 1, ...(writable.length === 0 ? {} : { noRestart: OLD_REPO_JOB }) };
}

/** The host line about one reset record. */
export function grantResetText({ childId, secrets, repoJob }: GrantReset): string {
	const dropped = secrets.length === 0 ? "It had no secret." : `The host dropped its secrets: ${secrets.join(", ")}.${repoJob ? "" : " It starts with no secret."}`;
	return `Team lead ${childId} is from before the grant rule. ${dropped}${repoJob ? ` ${OLD_REPO_JOB}` : ""}`;
}

/**
 * Give each stored team lead to the route and to `remember`, in start order. It starts no process.
 * A record with no grant mark is saved again under the grant rule. Returns what that dropped, for each record that lost something.
 * `tell` gets each one before its record is saved, so a host that dies between the two tells it again.
 */
export async function adoptTeamLeads(harness: Harness, route: TeamLeadRoute, remember: (record: TeamLeadRecord) => void, tell?: (reset: GrantReset) => Promise<void>): Promise<GrantReset[]> {
	const records = await allTeamLeadRecords(harness);
	const older: { before: TeamLeadRecord; after: TeamLeadRecord }[] = [];
	for (const record of records) {
		const current = record.grantRule === 1 ? record : underGrantRule(record);
		if (current !== record) older.push({ before: record, after: current });
		await route.adopt?.(current);
		remember(current);
	}
	// After the loop: what `tell` starts must know each stored team lead.
	const resets: GrantReset[] = [];
	for (const { before, after } of older) {
		const reset = { childId: after.childId, secrets: before.secrets, repoJob: after.noRestart !== undefined };
		if (reset.secrets.length > 0 || reset.repoJob) {
			await tell?.(reset);
			resets.push(reset);
		}
		await saveTeamLeadRecord(harness, after);
	}
	return resets;
}
