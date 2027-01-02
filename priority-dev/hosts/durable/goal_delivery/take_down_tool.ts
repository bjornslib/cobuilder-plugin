import { defineTool } from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { openAttentionItems } from "../attention_notification/attention_item.ts";
import { closeItem, type Closing } from "../attention_notification/closed_item.ts";
import { ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import { pushLeadWork, saveLeadWip } from "../repo_workspace/git_sync.ts";
import { escapeData } from "../stop_delivery/team_lead_data_quote.ts";
import type { TeamLeadRecord } from "../stop_delivery/team_lead_route.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { markLeadStopped, teamLeadRecord } from "../team_lead_registry/team_lead_records.ts";
import { closeHeldSteer, findHeldSteer } from "../waiting_lead/held_steer.ts";

/** Outcome returned when taking down a team lead cleanly. */
export type TakeDownResult = {
	childId: string;
	stopped: boolean;
	closedItems: number[];
	wipSaved: boolean;
	unmerged: { branch: string; aheadBy: number } | null;
};

/** Optional hooks and overrides for `takeDownTeamLead`. */
export type TakeDownOptions = {
	saveWip?(record: Readonly<TeamLeadRecord>): Promise<boolean> | boolean;
	workFolder?: string;
	orchestratorId?: string;
};

/** Dependencies for the orchestrator `take_down_team_lead` tool. */
export type TakeDownToolDeps = {
	takeDown(childId: string, orchestratorId?: string): Promise<TakeDownResult>;
	owns?(childId: string, orchestratorId: string): boolean;
};

async function runGit(ports: ProcessPort, cwd: string, args: string[]): Promise<string | null> {
	try {
		const result = await ports.run(["git", "-C", cwd, ...args], { cwd, timeoutMs: 10_000 });
		return result.exitCode === 0 ? result.stdout.trim() : null;
	} catch {
		return null;
	}
}

async function detectUnmerged(ports: ProcessPort, workFolder: string | undefined, baseCommit: string | undefined): Promise<{ branch: string; aheadBy: number } | null> {
	if (workFolder === undefined || workFolder === "") return null;
	const branch = await runGit(ports, workFolder, ["rev-parse", "--abbrev-ref", "HEAD"]);
	if (branch === null || branch === "") return null;
	const bases = [...new Set(["origin/HEAD", "main", "master", ...(baseCommit === undefined ? [] : [baseCommit])])];
	for (const base of bases) {
		const rawCount = await runGit(ports, workFolder, ["rev-list", "--count", `${base}..HEAD`]);
		if (rawCount === null) continue;
		const aheadBy = Number.parseInt(rawCount, 10);
		if (!Number.isNaN(aheadBy)) return aheadBy > 0 ? { branch, aheadBy } : null;
	}
	return null;
}

async function closeLeadAttentionItems(host: OversightHost, childId: string): Promise<number[]> {
	const open = (await openAttentionItems(host.harness, host.storage))
		.filter((item) => item.childId === childId)
		.toSorted((a, b) => (a.number ?? 0) - (b.number ?? 0));
	const closing: Closing = { reason: "taken down", by: "host", closedAt: host.steering.now(), answer: "Team lead taken down." };
	const closedItems: number[] = [];
	for (const item of open) {
		if ((await findHeldSteer(host.harness, item.actionHash)) !== undefined) {
			await closeHeldSteer(host.harness, item.actionHash, closing);
			if (item.number !== undefined) closedItems.push(item.number);
		} else {
			const closed = await closeItem(host.harness, item.actionHash, closing);
			if (closed?.item.number !== undefined) closedItems.push(closed.item.number);
		}
	}
	return closedItems;
}

/**
 * Cleanly take down a team lead: validate existence, cancel recovery and process-exit timers,
 * run optional WIP save, stop the process without setting `noRestart`, close open attention
 * items for `childId` with reason `"taken down"`, record `stoppedAt`, and report unmerged commits.
 */
export async function takeDownTeamLead(host: OversightHost, childId: string, options: TakeDownOptions = {}): Promise<TakeDownResult> {
	const record = await teamLeadRecord(host.harness, childId);
	if (record === undefined) throw new Error(`Unknown team lead ${childId}`);
	if (options.orchestratorId !== undefined && ownerOf(record, host.orchestratorId) !== options.orchestratorId) {
		throw new Error(`Unknown team lead ${childId}`);
	}
	const workFolder = options.workFolder ?? host.takeDownControl?.workFolder(childId) ?? (record as TeamLeadRecord & { workFolder?: string }).workFolder;
	host.takeDownControl?.cancelRecovery(childId) ?? host.budgetControl?.cancelRecovery(childId);
	await host.budgetControl?.clearRecovery(childId);
	host.takeDownControl?.suppressExit(childId);
	const saveWip = options.saveWip ?? host.takeDownControl?.saveWip;
	const wipSaved = saveWip === undefined ? Boolean(await saveLeadWip(workFolder, childId)) : Boolean(await saveWip(record));
	await (host.takeDownControl?.stopLead(childId) ?? host.budgetControl?.stopLead(childId));
	const closedItems = await closeLeadAttentionItems(host, childId);
	await markLeadStopped(host.harness, childId, host.steering.now());
	const canPush = (record.workspace ?? "own") === "own" && record.access !== "read";
	if (canPush) {
		try {
			await (host.takeDownControl?.pushWork?.(childId, workFolder) ?? pushLeadWork(workFolder, childId, []));
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			console.error(`Git push for team lead ${childId} failed: ${host.redact(message)}`);
		}
	}
	const unmerged = await detectUnmerged(host.steering.ports, workFolder, record.baseCommit);
	return { childId, stopped: true, closedItems, wipSaved, unmerged };
}

function formatTakeDownResult(result: TakeDownResult): string {
	const closed = result.closedItems.length === 0 ? "none" : result.closedItems.map((n) => `#${n}`).join(", ");
	const unmerged = result.unmerged === null ? "none" : `${escapeData(result.unmerged.branch)} (${result.unmerged.aheadBy} ahead)`;
	return [
		`Team lead ${escapeData(result.childId)} taken down.`,
		`stopped: ${result.stopped}`,
		`closedItems: ${closed}`,
		`wipSaved: ${result.wipSaved}`,
		`unmerged: ${unmerged}`,
	].join("\n");
}

/** Durable tool `take_down_team_lead`: stop a team lead cleanly while keeping its session for restart. */
export function takeDownTool(d: TakeDownToolDeps) {
	return defineTool({
		name: "take_down_team_lead",
		description: "Stop a team lead cleanly without blocking restart, closing its open attention items and reporting any unmerged commits. Its session is kept for restart_team_lead.",
		parameters: obj({ childId: str() }),
		replay: "unsafe",
		execute: async (args, api) => {
			const callerId = String(api.conversationId);
			if (d.owns !== undefined && !d.owns(args.childId, callerId)) throw new Error(`Unknown team lead ${escapeData(args.childId)}`);
			const result = await d.takeDown(args.childId, callerId);
			return { output: [{ type: "text" as const, text: formatTakeDownResult(result) }] };
		},
	});
}
