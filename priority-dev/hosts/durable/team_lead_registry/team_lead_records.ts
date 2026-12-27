import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness } from "@earendil-works/pi-durable";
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

/** Give each stored team lead to the route and to `remember`, in start order. It starts no process. */
export async function adoptTeamLeads(harness: Harness, route: TeamLeadRoute, remember: (record: TeamLeadRecord) => void): Promise<void> {
	const stored = (await harness.snapshot(TeamLeadRecords, BACKGROUND_CONTEXT))?.leads ?? {};
	for (const record of Object.values(stored).toSorted((a, b) => a.startedAt - b.startedAt)) {
		await route.adopt?.(record);
		remember(record);
	}
}
