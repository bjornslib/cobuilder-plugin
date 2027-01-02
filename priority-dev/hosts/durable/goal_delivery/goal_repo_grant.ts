import { BACKGROUND_CONTEXT, type Context } from "@earendil-works/chord/context";
import { type ConversationId, defineDoc, type EntryRecord, type Harness, type Transaction } from "@earendil-works/pi-durable";
import { ENGINEER_INPUT, isEngineerEntry, isSentByEngineer } from "../engineer_channels/engineer_input.ts";
import { entryText, turnEntries } from "../secret_sharing/engineer_grant.ts";

/** Session-scope document kind storing approved repo keys (`owner/name`) per goal id. */
export const GOAL_REPO_GRANTS_KIND = "priority.goal_repo_grants";

/** A started team lead and the goal id it belongs to, for resolving follow-up turns. */
export type GoalLeadRef = { childId: string; goalId?: string | undefined };

const GoalRepoGrants = defineDoc<{ grants: Record<string, string[]> }>({
	kind: GOAL_REPO_GRANTS_KIND,
	version: 1,
	scope: "session",
	initial: () => ({ grants: {} }),
	checkpointWhen: () => false,
});

const LEAD_INPUT = /^(?:<team-lead-data childId="([^"]*)">|<board-data author="([^"]*)")/;

const grantScopeKey = (goalId: string, orchestratorId?: string) => (orchestratorId === undefined ? goalId : `${orchestratorId}:${goalId}`);

/** Return true when `repoKey` (case-insensitive `owner/name`) is approved for `goalId` (scoped to `orchestratorId` when given). */
export async function goalHasRepoGrant(harness: Harness, goalId: string, repoKey: string, orchestratorId?: string): Promise<boolean> {
	const grants = (await harness.snapshot(GoalRepoGrants, BACKGROUND_CONTEXT))?.grants;
	const scopeKey = grantScopeKey(goalId, orchestratorId);
	if (grants === undefined || !Object.hasOwn(grants, scopeKey)) return false;
	return grants[scopeKey]!.includes(repoKey.toLowerCase());
}

/** Record `(goalId, repoKey)` in `priority.goal_repo_grants` inside the caller's transaction, scoped to `orchestratorId` when given. */
export async function recordGoalRepoGrant(tx: Transaction, goalId: string, repoKey: string, orchestratorId?: string): Promise<void> {
	const key = repoKey.toLowerCase();
	const scopeKey = grantScopeKey(goalId, orchestratorId);
	const doc = await tx.doc(GoalRepoGrants);
	if (!Object.hasOwn(doc.grants, scopeKey)) doc.grants[scopeKey] = [key];
	else if (!doc.grants[scopeKey]!.includes(key)) doc.grants[scopeKey]!.push(key);
}

function goalIdOfEntry(entry: EntryRecord, leads: GoalLeadRef[]): string | undefined {
	const text = entryText(entry);
	if (isEngineerEntry(entry)) {
		const [, about, body] = ENGINEER_INPUT.exec(text) ?? [];
		if (body === undefined) return undefined;
		if (about === undefined || body.startsWith("Goal:")) {
			return body.startsWith("Goal:") && body.slice("Goal:".length).trim() !== "" ? `goal:${entry.id}` : undefined;
		}
		return leads.find((lead) => lead.childId === about)?.goalId;
	}
	if (isSentByEngineer(entry)) return undefined;
	const [, stopped, author] = LEAD_INPUT.exec(text) ?? [];
	const childId = stopped ?? author;
	return childId === undefined ? undefined : leads.find((lead) => lead.childId === childId)?.goalId;
}

/** Resolve the single active `goalId` for a turn's starting entries, or undefined when none applies. */
export function goalIdForTurnEntries(entries: (EntryRecord | undefined)[], leads: GoalLeadRef[]): string | undefined {
	const ids = new Set(entries.flatMap((entry) => (entry === undefined ? [] : (goalIdOfEntry(entry, leads) ?? []))));
	if (ids.size > 1) throw new Error("This turn points to two different goals, so no team lead started. Start one job for each goal.");
	return ids.values().next().value;
}

/** Resolve the active `goalId` of the running turn in `conversationId`. */
export async function activeGoalId(harness: Harness, conversationId: ConversationId, context: Context, leads: GoalLeadRef[]): Promise<string | undefined> {
	return goalIdForTurnEntries(await turnEntries(harness, conversationId, context), leads);
}
