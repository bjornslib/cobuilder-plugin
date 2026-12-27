# Epic Technical Solution Design: E4, team lead view

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E4

## Scope and Intent

The web page shows what each team lead did and where it is now. Code builds each
value from records and from harness events. No model writes a status. The one line
is a quote of the team lead, so it is data. The epic adds no control that changes a
team lead.

The coding harness adapter of board slice 34 parses each session file and each
output line. This epic adds members to it, and no Pi format appears in the host.
Board slice 37 makes the route track a turn in progress, so this epic reuses that
for `working`.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `conversation_view/own_session_entries.ts` (new), `conversation_route.ts` | Own session entries | 20 |
| `stop_delivery/session_read.ts` | Read from a line number | 20 |
| `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_session.ts` | Entries from session text | 20 |
| `web_page/conversation_pane.js`, `page_view.js`, `page_style.css` | Source switch and link | 20 |
| `team_lead_registry/team_lead_status.ts` (new) | The status rule | 21 |
| `stop_delivery/rpc_team_lead_route.ts`, `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_harness.ts` | Activity and session figures | 21 |
| `engineer_channels/web_page_state.ts`, `web_page/page_view.js`, `page_rules.js` | Row fields and order | 21 |

## Types & Signatures

```ts
export type OwnSession = { entries: ConversationEntry[]; note?: string };
export function createOwnSessionReader(ports: ProcessPort, session: SessionReader): (childId: string, file: string) => Promise<OwnSession>;

// session reader, added member
entries(text: string, fromLine: number): { entries: ConversationEntry[]; lines: number };

// coding harness adapter: a request line for the figures, and a signal with them
statsLine(): string;
// LeadSignal gains { kind: "stats"; percent: number | null; window: number | null; cost: number | null }

export type LeadActivity = { live: boolean; busy: boolean; since?: number; text?: string };
export type SessionStats = { percent: number | null; window: number | null; cost: number | null };
activity?(childId: string): LeadActivity | undefined;
stats?(childId: string): Promise<SessionStats | null>;

export type TeamLeadStatusName = "working" | "stopped" | "done" | "lost link" | "unknown";
export function teamLeadStatus(facts: StatusFacts): { status: TeamLeadStatusName; since: number | null };
```

**Own session.** Each read uses the safe read of slice 5. The reader keeps the line
count and reads only new lines. A changed file is read again. Thinking blocks give
no entry. The route redacts each text and returns at most the newest 500 entries,
with a note. The page link is `#conv=<id>&src=own&entry=<n>`.

**Poll limit.** One poll of an open own session ends within 2 seconds, on a session
file of 10 MB, with team leads over ssh. Over that limit, slice 20 does not pass,
and the engineer decides (abort rule of the design).

**Status rules, in order.**

1. No activity from the route: `unknown`.
2. Live and in a run: `working`.
3. The last stop read failed: `unknown`.
4. Settled after the last read stop: `stopped`.
5. The newest Reading says done: `done`.
6. Not live: `lost link`.
7. No stop read yet: `unknown`.
8. Else: `stopped`.

After a host restart, the route reports each adopted team lead as not live. So a
done one reads `done`, and each other one reads `lost link`.

The row keeps the badge for open items. The one line is the first line of the newest
text, redacted, then cut at 160 characters. The state route starts no command on the
team lead machine. The host asks for figures at each stop.

## Slice Decomposition

1. **Slice 20**: the own session. It needs slice 5.
2. **Slice 21**: status, line, and figures. It needs slices 8 and 20, and board
   slice 37.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 20 | `own_session_entries.test.ts`, `conversation_route.test.ts`, `web_page/conversation_pane.test.ts` | Entry kinds, only new lines, a link reads nothing, redaction before the cut, markup shows as text |
| 21 | `team_lead_status.test.ts`, `session_stats.test.ts`, `web_gateway.test.ts`, `web_page/page_view.test.ts` | Each rule, a refused figure request, row order, no command at a state read |

Slice 20 also records the time of one poll on a large session file. The harness
contract test gives the new members to the scripted adapter too.

Two live runs on the studio follow. For slice 20, the page shows the session of a
real team lead. For slice 21, a real team lead reads `working`, then `stopped` or
`done`. The records are `slice-20-record.md` and `slice-21-record.md` in
`docs/plans/openrig-borrowings/live/`.

## Risks & Open Questions

- A team lead can forge its own figures and line. The gate never reads them.
- Cost may miss sub agents. Not checked.
- The redactor matches exact text. An encoded value shows.
- After a host restart or a studio start, many rows that are not done show
  `lost link` until a press or a steer starts them.
- Each poll of an open session starts one process. The design aborts if the page
  becomes too slow.
