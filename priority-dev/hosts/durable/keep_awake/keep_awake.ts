// The keeper of the beat file: each minute the host writes it while the team needs the machine (ADR-0057).
import { writeFile } from "node:fs/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, InboxDoc, LiveDoc } from "@earendil-works/pi-durable";
import { leadWaitsForEngineer } from "../../../core/policy_execution/priority_policy.ts";
import { openAttentionItems } from "../attention_notification/attention_item.ts";
import { openOrchestrators } from "../orchestrator_registry/orchestrator_records.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { newestReadingsOf } from "../waiting_lead/waiting_state.ts";
import { recordWork } from "./last_work.ts";
import { type AwakeLimits, mustStayAwake } from "./must_stay_awake.ts";

const CHECK_MS = 60_000;

export type KeepAwakeOptions = {
	host: OversightHost;
	route: TeamLeadRoute;
	beatFile: string;
	limits: AwakeLimits;
	now?(): number;
	/** Runs `run` each `ms` and returns the cancel. Omitted: an interval. */
	every?(ms: number, run: () => Promise<void>): () => void;
};

const interval = (ms: number, run: () => Promise<void>) => {
	const timer = setInterval(run, ms);
	return () => clearInterval(timer);
};

/** True while any open orchestrator (chief or co-orchestrator) has a run, or an input waits for one. */
async function orchestratorBusy({ harness, orchestratorId }: OversightHost): Promise<boolean> {
	for (const orch of await openOrchestrators(harness, orchestratorId)) {
		const id = Number(orch.id) as ConversationId;
		if ((await harness.snapshot(LiveDoc, id, BACKGROUND_CONTEXT))?.run !== undefined) return true;
		if (((await harness.snapshot(InboxDoc, id, BACKGROUND_CONTEXT))?.items.length ?? 0) > 0) return true;
	}
	return false;
}

/** The waits on the engineer that are open: a stop of a team lead that waits on him, or an attention item. Each has a name for as long as it lasts, and its start. */
async function openWaits({ harness, storage }: OversightHost): Promise<{ name: string; since: number }[]> {
	const leads = (await newestReadingsOf(harness)).filter(({ newest }) => leadWaitsForEngineer(newest));
	const items = await openAttentionItems(harness, storage);
	return [
		...leads.map(({ childId, newest }) => ({ name: `lead ${childId}`, since: Date.parse(newest!.reading.at) })),
		...items.flatMap(({ actionHash, time }) => (time === undefined ? [] : { name: `item ${actionHash}`, since: time })),
	];
}

/**
 * Check once, then each minute, and write `beatFile` while `mustStayAwake` holds. The start of the host is not work.
 * A check that fails logs its error and writes nothing; the next one tries again. It resolves after the first check.
 */
export async function keepAwake({ host, route, beatFile, limits, now = Date.now, every = interval }: KeepAwakeOptions): Promise<{ close(): void }> {
	const check = async () => {
		try {
			const at = now();
			const leads = host.teamLeads();
			const turnRunning = leads.some(({ childId }) => route.turnRunning?.(childId) === true);
			const busy = await orchestratorBusy(host);
			const waits = await openWaits(host);
			// A turn that started and stopped between two checks shows as the last stop of its lead.
			const stoppedAt = Math.max(0, ...leads.map((lead) => lead.lastStopAt ?? 0));
			const lastWorkAt = await recordWork(host, { at, working: turnRunning || busy, stoppedAt, waits: waits.map((wait) => wait.name) });
			const newestWaitSince = waits.length === 0 ? undefined : Math.max(...waits.map((wait) => wait.since));
			const signs = { turnRunning, orchestratorBusy: busy, newestWaitSince, lastWorkAt };
			if (mustStayAwake(signs, at, limits)) await writeFile(beatFile, `${new Date(at).toISOString()}\n`);
		} catch (error) {
			console.error(`The beat check failed: ${host.redact(String(error))}`);
		}
	};
	await check();
	return { close: every(CHECK_MS, check) };
}
