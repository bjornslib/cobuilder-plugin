import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { buildDayReport, dayOf } from "./day_report.ts";
import { reportSources } from "./report_sources.ts";
import { storedReports, windowAt } from "./report_store.ts";

export type DayAnswer = { status: number; body: unknown };

const PREFIX = "/api/day/";

/**
 * `GET /api/day/<date>`: today is built now from the host records, and a past day is its stored report or 404. A GET writes nothing.
 * Null for another request.
 */
export async function dayRoute(method: string | undefined, path: string, o: { host: OversightHost; storeFile: string }): Promise<DayAnswer | null> {
	if (method !== "GET" || !path.startsWith(PREFIX)) return null;
	const date = path.slice(PREFIX.length);
	const reports = await storedReports(o.host.harness);
	const stored = Object.hasOwn(reports, date) ? reports[date] : undefined;
	const now = o.host.steering.now();
	if (date === dayOf(now)) {
		const report = await buildDayReport(reportSources(o), windowAt(now, reports), (text) => o.host.redact(text));
		return { status: 200, body: { report, sent: stored?.sentAt ?? null } };
	}
	if (stored === undefined) return { status: 404, body: { error: "No report for this day." } };
	return { status: 200, body: { report: stored.report, sent: stored.sentAt ?? null } };
}
