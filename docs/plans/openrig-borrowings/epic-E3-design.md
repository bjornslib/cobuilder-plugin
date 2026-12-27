# Epic Technical Solution Design: E3, day report

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E3

## Scope and Intent

Code folds the records of the host into one day report. No model runs. The report
reads no session file and calls no team lead machine. It does not check that a
done job is done.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `day_report/day_report.ts`, `report_sources.ts` (new) | Sources and the fold | 18 |
| `board_wake/lead_steers/send_lead_steer.ts`, `orchestrator_board/run_board_post.ts` | Keep one record of each Board send | 18 |
| `engineer_channels/web_gateway.ts` | `GET /api/day/<date>` | 18, 19 |
| `web_page/day_report_view.js` (new), `page_view.js`, `index.html`, `page_style.css` | The tab | 18 |
| `day_report/report_text.ts`, `report_delivery.ts` (new) | Text, stored reports, send | 19 |
| `engineer_channels/web_page_host.ts`, `telegram_gateway.ts` | `--report-at HH:MM` | 19 |
| `priority-dev/tools/machines/lightning_studio/host.sh` (board slice 35) | Pass the flag to the host | 19 |

## Types & Signatures

```ts
export type SectionName = "ran" | "needsYou" | "reportedDone" | "sentWithoutYou" | "yourDecisions" | "heldBack" | "stillOpen";
export type DayReport = {
  date: string; from: number; to: number;
  sections: Record<SectionName, ReportLine[]>;
  counts: { escalations: number; blockedSteers: number };
  unread: { source: string; cause: string }[];
  tone: "quiet" | "busy" | "partial";
};
export function buildDayReport(s: ReportSources, window: { from: number; to: number }, redact: (t: string) => string): Promise<DayReport>;
export type BoardSend = { at: number; kind: "board-steer" | "board-post"; childId?: string; text: string; by: "host" | "engineer" };
export function createReportDelivery(o: DeliveryOptions): Promise<{ tick(): Promise<void>; close(): Promise<void> }>;
```

| Section | Source and rule |
|---|---|
| `ran` | Team lead records with a start or a newest Reading in the window |
| `needsYou` | Each open item |
| `reportedDone` | Newest Reading says done, in the window. The heading says "not checked" |
| `sentWithoutYou` | Steer records and Board sends in the window that no press made, also the fixed steer after a blocker reply. A lost steer says "lost" |
| `yourDecisions` | Closed records of the engineer in the window |
| `heldBack` | Items opened in the window and not closed as `allowed` |
| `stillOpen` | Each team lead not done and not ended, with its oldest item |

Each source runs in its own `try`. A failed source goes to `unread` with its
redacted cause, and the tone is then `partial`, never `quiet`.

The page lists today and six days before it. Today is built at the request. A past
date gives the stored report, or 404. The day list reads each past day one time
to label it `sent HH:MM` or `not sent`. Today reads `so far today`.

**Window.** The report starts at the end of the newest stored report. With no
stored report, it starts 24 hours before the build. It ends at the build time.

**Delivery.** A tick runs every 30 seconds. A report is due when the set time of
today is past and the store holds no report for today. The host stores it as
`sending`, sends it, and stores `sent`. A stored date is not sent again. On a
studio that was stopped at the set time, the first tick after the start sends it.
The report and its timer never count as work for the sleep rule.

A studio stop can lose the writes of the last seconds. A report that was sent in
those seconds is then sent again.

## Slice Decomposition

1. **Slice 18**: sources, fold, Board send records, route, and tab. It needs slices
   9 and 16.
2. **Slice 19**: text, stored reports, flag, and send. It needs board slice 37.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 18 | `day_report.test.ts`, `report_sources.test.ts`, `web_gateway_day.test.ts`, `web_page/day_report_view.test.ts` | Each section from seeded records. A failing source gives `partial`. No model call. The request writes nothing |
| 19 | `report_delivery.test.ts`, `web_page_host_report.test.ts` | Fake clock and fake Telegram. One send for each date, also after a restart and after a late start |

One live run on the studio proves slice 19 with real Telegram. It states the time
zone of `--report-at`. Its record is
`docs/plans/openrig-borrowings/live/slice-19-record.md`.

## Risks & Open Questions

- A team lead that said done and ran again leaves no trace in `reportedDone`.
- Items closed before E2 are not in the report.
- A crash during a send leaves the delivery unknown. The host does not send again.
- The studio writes its logs in UTC (board slice 32 record), so `--report-at` is
  likely in UTC there. Slice 19 checks it on the studio.
- A studio that was stopped at the set time sends the report at the next start,
  so it can arrive late.
