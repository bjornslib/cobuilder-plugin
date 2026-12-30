import type { Harness } from "@earendil-works/pi-durable";
import { textParts } from "../telegram_delivery/telegram_outbox.ts";
import { buildDayReport, dayOf } from "./day_report.ts";
import type { ReportSources } from "./report_sources.ts";
import { saveReport, storedReports, windowAt } from "./report_store.ts";
import { reportText } from "./report_text.ts";

export type ReportDeliveryOptions = {
	harness: Harness;
	sources: ReportSources;
	redact(text: string): string;
	/** The host-local time of day of the send. */
	at: { hour: number; minute: number };
	/** The chats that get the report. None means that no chat is known yet. */
	chats(): Promise<number[]>;
	send(message: { chat_id: number; text: string }): Promise<unknown>;
	now(): number;
	/** Runs `run` each `ms` until the returned function is called. Default: a timer that does not keep the process. */
	every?(ms: number, run: () => Promise<void>): () => void;
	log?(line: string): void;
};

export type ReportDelivery = { tick(): Promise<void>; close(): Promise<void> };

const TICK_MS = 30_000;

function everyTimer(ms: number, run: () => Promise<void>): () => void {
	const timer = setInterval(() => void run(), ms);
	timer.unref();
	return () => clearInterval(timer);
}

/** Build the report of today and send it, when its time passed and no report of today is stored. */
async function deliverDue(o: ReportDeliveryOptions): Promise<void> {
	const now = o.now();
	if (now < new Date(now).setHours(o.at.hour, o.at.minute, 0, 0)) return;
	const reports = await storedReports(o.harness);
	if (reports[dayOf(now)] !== undefined) return;
	const chats = await o.chats();
	if (chats.length === 0) return;
	const report = await buildDayReport(o.sources, windowAt(now, reports), o.redact);
	// Stored before the first send: after a failure or a kill midway, this date is never sent again.
	await saveReport(o.harness, { report, state: "sending" });
	const parts = textParts(o.redact(reportText(report)));
	for (const chat_id of chats) for (const text of parts) await o.send({ chat_id, text });
	await saveReport(o.harness, { report, state: "sent", sentAt: o.now() });
}

/**
 * Send the day report once for each day, on the first tick after its time. It ticks once before it returns. The delivery is no work of the
 * host: it starts no turn and writes no beat.
 */
export async function createReportDelivery(o: ReportDeliveryOptions): Promise<ReportDelivery> {
	const log = o.log ?? ((line: string) => console.log(line));
	let running: Promise<void> | undefined;
	const tick = () =>
		(running ??= deliverDue(o)
			.catch((error: unknown) => log(`The day report was not sent: ${o.redact(error instanceof Error ? error.message : String(error))}`))
			.finally(() => {
				running = undefined;
			}));
	const cancel = (o.every ?? everyTimer)(TICK_MS, tick);
	await tick();
	return {
		tick,
		async close() {
			cancel();
			await running;
		},
	};
}
