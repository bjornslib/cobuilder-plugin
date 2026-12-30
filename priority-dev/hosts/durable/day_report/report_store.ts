import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness } from "@earendil-works/pi-durable";
import type { DayReport } from "./day_report.ts";

/** A report that the delivery built. `sending` is kept when a send stops midway, so the date is never sent twice. */
export type StoredReport = { report: DayReport; state: "sending" | "sent"; sentAt?: number };

const DayReports = defineDoc<{ reports: Record<string, StoredReport> }>({
	kind: "priority.day_reports",
	version: 1,
	scope: "session",
	initial: () => ({ reports: {} }),
	checkpointWhen: () => false,
});

/** The stored reports by date. A read writes nothing. */
export async function storedReports(harness: Harness): Promise<Record<string, StoredReport>> {
	return (await harness.snapshot(DayReports, BACKGROUND_CONTEXT))?.reports ?? {};
}

export async function saveReport(harness: Harness, stored: StoredReport): Promise<void> {
	await harness.commit(async (tx) => {
		(await tx.doc(DayReports)).reports[stored.report.date] = stored;
	}, BACKGROUND_CONTEXT);
}

/** The window of a report that is built at `now`: from the end of the newest stored report before it, else from 24 hours before. */
export function windowAt(now: number, reports: Record<string, StoredReport>): { from: number; to: number } {
	const ends = Object.values(reports)
		.map((stored) => stored.report.to)
		.filter((to) => to < now);
	return { from: ends.length > 0 ? Math.max(...ends) : now - 24 * 60 * 60 * 1000, to: now };
}
