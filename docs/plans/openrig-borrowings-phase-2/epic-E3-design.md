# Epic Technical Solution Design: E3, day report

Feature: openrig-borrowings-phase-2
Epic ID: E3

## Scope and Intent

Code folds the records of the host into one day report. No model runs.

- Slice 7 shows the report on the web page.
- Slice 8 sends it to Telegram once a day at a set time.

The report covers the Durable host only. It does not read session files or call
the team lead machine. It does not check that a `done` job is done. E3 needs E1
team lead state. It needs E2 closed records for the decisions section.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| File | Change | Slice |
|---|---|---|
| `day_report/day_report.ts` (new) | Folds the sources into one `DayReport` | 7 |
| `day_report/report_sources.ts` (new) | One reader for each source | 7 |
| `day_report/report_text.ts` (new) | Plain text of a report | 8 |
| `day_report/report_delivery.ts` (new) | Stored reports, the clock, the send | 8 |
| `steer_delivery/authorization_record.ts`, `steer_team_lead_tool.ts` | The record keeps the steer `text` | 7 |
| `engineer_channels/web_gateway.ts` | `GET /api/day/<date>` | 7, 8 |
| `engineer_channels/web_page/day_report_view.js` (new), `page_view.js`, `index.html`, `page_style.css` | A Day report tab | 7 |
| `engineer_channels/telegram_gateway.ts` | Gives the chats of the engineer | 8 |
| `engineer_channels/web_page_host.ts` | `--report-at HH:MM`, start and close of the delivery | 8 |
| `test_support/web_page_preview.ts` (from E7) | Scenes with a quiet, a busy, and a partial report | 7 |

## Types & Signatures

```ts
// day_report/day_report.ts
export type SectionName = "ran" | "needsYou" | "reportedDone" | "sentWithoutYou" | "yourDecisions" | "heldBack" | "stillOpen";
export type RecordLink =
	| { type: "item"; number: number }
	| { type: "steer"; childId: string; actionHash: string }
	| { type: "team-lead"; childId: string };
export type ReportLine = { time: number; text: string; record: RecordLink };
export type SourceName = "team leads" | "open items" | "closed items" | "steers";
export type DayReport = {
	date: string; from: number; to: number;
	sections: Record<SectionName, ReportLine[]>;
	counts: { escalations: number; blockedSteers: number };
	unread: { source: SourceName; cause: string }[];
	tone: "quiet" | "busy" | "partial";
};
export type ReportSources = {
	teamLeads(): Promise<TeamLeadState[]>;
	openItems(): AttentionItem[];
	closedItems(): ClosedItem[];
	steers(): AuthorizationRecord[];
};
export function buildDayReport(s: ReportSources, window: { from: number; to: number }, redact: (t: string) => string): Promise<DayReport>;

// day_report/report_sources.ts
export function storeSources(harness: Harness, storeFile: string): ReportSources;

// steer_delivery/authorization_record.ts
text?: string; // AuthorizationRecord. lostAt comes from E1.

// day_report/report_delivery.ts
export type Delivery = { state: "sending" | "sent" | "failed"; at: number; parts: number; sentParts: number };
export type StoredDayReport = { report: DayReport; delivery: Delivery };
export type DeliveryClock = { startedAt: number }; // kind priority.day_report_clock, written once
export function readStoredReport(harness: Harness, date: string): Promise<StoredDayReport | undefined>;
export function createReportDelivery(o: {
	harness: Harness; sources: ReportSources; api: TelegramApi; chats(): number[];
	at: { hour: number; minute: number }; now(): number; redact(t: string): string; log(line: string): void;
}): Promise<{ tick(): Promise<void>; close(): Promise<void> }>;
```

**Sections.** "In the window" means later than `from` and not later than `to`.

| Section | Source and rule |
|---|---|
| `ran` | Team leads with `startedAt` or `lastStopAt` in the window |
| `needsYou` | Every open item |
| `reportedDone` | Team leads whose newest Reading says `done`, with `lastStopAt` in the window. The heading says "not checked" |
| `sentWithoutYou` | Records with `sentAt` in the window and a rule other than `engineer-press`. A record with `lostAt` at or after `sentAt` says "lost" |
| `yourDecisions` | Closed records in the window with `by` equal to `engineer` |
| `heldBack` | Gate items, open or closed, opened in the window and not closed as `allowed` |
| `stillOpen` | Each team lead not done and not ended, with its oldest open item and its age, or its last stop |

`counts` counts question items and gate items opened in the window, open or
closed. The success metric reads them.

**Unread sources.** `buildDayReport` calls each source in its own `try`. A failed
source goes to `unread` with its redacted cause. The tone is then `partial`,
never `quiet`. `quiet` means no line and no unread source.

**Window.** `from` is the `to` of the newest stored report that was sent. With
none, it is the time the delivery first started. With no delivery, it is 24 hours
before now.

**Page.** The tab lists today and the six days before it. It shows the seven
sections in this order: Waits for you, Sent without you, Held back, Reported done
(not checked), Your decisions, Still open, What ran.

**Route.** `GET /api/day/<date>` needs the page token. The date is `YYYY-MM-DD` in
the time zone of the host. Today gives a live report, built at the request, plus the
delivery of today when one exists. A past date gives the stored report, or 404. A bad date gives
400. The route writes nothing.

**Delivery.** `--report-at HH:MM` turns it on, in host local time. Stored reports
are the document family `priority.day_report`, keyed by date. A tick runs
every 30 seconds. A report is due when
three facts hold. The time of today has passed. The delivery first started
before that time. No stored report exists for today. The tick
stores the report with state `sending`, then sends it in `textParts`, and then
stores `sent`. A date with any stored report is never sent again. A failed send
is tried again in the same process, at most 5 times, and then reads `failed`.

**Chats.** With `--telegram-all-jobs`, the report goes to the chat of that user,
and it waits until the host knows the chat. Otherwise it goes to each id of
`--telegram-allow`, which is the private chat of that user.

**Timer.** Pi Durable 1.8.0 has no cron or recurring schedule. It does have tasks
that sleep until a time (`defineTask`, `sleepUntil`). A probe showed that such a
task fires after a harness restart. This design uses a plain interval and the
stored report instead. The stored report gives the once-only rule in both cases.

## Slice Decomposition

1. **Slice 7**: the sources, the fold, the steer text, the route, and the tab.
2. **Slice 8**: the text form, stored reports, the flag, and the send.

## Test Plan

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

| Slice | Test files | What they assert |
|---|---|---|
| 7 | `day_report/day_report.test.ts`, `report_sources.test.ts`, `engineer_channels/web_gateway_day.test.ts`, `web_page/day_report_view.test.ts` | Each section against seeded records. A throwing source gives `partial`. No model call. Secrets redacted. The request writes nothing |
| 8 | `day_report/report_delivery.test.ts`, `engineer_channels/web_page_host_report.test.ts` | A fake clock and a fake Telegram. One send for each date, also after a restart. The right chats. A bad flag stops the start |

## Risks & Open Questions

Facts in the code that make the slices harder:

- An authorization record holds no steer text
  (`steer_delivery/authorization_record.ts` lines 9 to 19). Older records show
  "text not kept".
- The team lead state keeps only the newest stop. A team lead that said `done`
  and then ran again leaves no trace in `reportedDone`.
- A retired item leaves no readable record. Items closed before E2 are not in
  the report.
- `waitingWorkReport` reads four kinds in one call, so one bad document fails
  all of them. The report needs its own reader for each kind.
- The Telegram outbox drops a message about no job unless all-jobs is set
  (`telegram_delivery/telegram_job_chat.ts`, `telegramChatFor`). The report
  cannot go through the outbox.
- The Telegram Bot API gives no idempotency key. A crash during a send leaves
  the delivery unknown. This design does not send it again, so it can be lost.
  The page still has the records.
- The host and the engineer can sit in different time zones.
- `web_page_host.ts` has 192 lines. The flag and the start belong in a small new
  function or file.
- E7 also adds a tab to `page_view.js` and `index.html`. Merge the tab code.
- `mockups/day-report.html` shows the report, and Gate 2b is pending.

The open questions of this epic are lines 2 and 3 of `01-product.md`.
