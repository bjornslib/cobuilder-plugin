# Epic Technical Solution Design: E4, team lead view

Feature: openrig-borrowings-phase-2
Epic ID: E4

## Scope and Intent

The web page shows what each team lead did and where it is now. Slice 9 adds the
own session of a team lead to the conversation view. Slice 10 adds a status with
its age, one line, context use, and cost to each row.

Code builds each value from records and from Pi events. No model writes a status.
The one line is a quote of the text of the team lead, so it is data.

The screen is `mockups/team-lead.html`. The check line on that screen belongs to
E5. The epic adds no control that changes a team lead.

It depends on E1: the team lead state document, `running`, and the restore.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

Slice 9:

- New: `conversation_view/own_session_entries.ts` and its test.
- Changed: `stop_delivery/session_read.ts` (from the first plan) and its test. It
  gains a read from a line number.
- Changed: `conversation_view/conversation_route.ts`,
  `team_lead_oversight/oversight_host.ts`,
  `engineer_channels/web_page/conversation_pane.js`,
  `engineer_channels/web_page/page_view.js`,
  `engineer_channels/web_page/index.html`,
  `engineer_channels/web_page/page_style.css`.
- Changed tests: `engineer_channels/web_page/conversation_pane.test.ts`,
  `engineer_channels/web_page/conversation_tab.test.ts`.
- Changed test support: `test_support/web_page_preview.ts` (new in E7, slice 1).
  It gains a scene with team leads for the browser check.

Slice 10:

- New: `team_lead_state/team_lead_status.ts`, `stop_delivery/session_stats.ts`,
  `stop_delivery/rpc_requests.ts`, and their tests.
- Changed: `stop_delivery/team_lead_route.ts`,
  `stop_delivery/rpc_team_lead_route.ts`, `team_lead_state/team_lead_state.ts`
  (from E1), `team_lead_oversight/oversight_host.ts`,
  `engineer_channels/web_page_state.ts`,
  `engineer_channels/web_page/page_view.js`,
  `engineer_channels/web_page/page_rules.js`,
  `engineer_channels/web_page/digest_pane.js`,
  `engineer_channels/web_page/page_style.css`, `DDD-VOCABULARY.md` (the entry
  "Team lead status").
- Changed tests: `engineer_channels/web_gateway.test.ts` pins the status
  `needs you` at lines 162 and 208. `engineer_channels/web_page/page_view.test.ts`
  and `digest_pane.test.ts` use it in fixtures.

## Types & Signatures

### What exists

```ts
conversationView(method: string | undefined, url: string, o: ConversationViewOptions): Promise<{ status: number, body: unknown } | null>
readConversations(host: OversightHost, storeFile: string): Promise<Conversations>
sessionTranscript(ports: ProcessPort, ref: TranscriptRef, options?): Promise<{ lines: string[], truncated: boolean }>
webPageState(host: OversightHost, storeFile: string, policy?: PolicySource): Promise<WebPageState>
createRpcTeamLeadRoute(options: RouteOptions): TeamLeadRoute
```

`sessionTranscript` runs `cat` on the whole file, so the page cannot use it.

### Slice 9

```ts
// conversation_view/own_session_entries.ts (new)
export type OwnSession = {
  entries: ConversationEntry[]
  note?: string
}
export function createOwnSessionReader(ports: ProcessPort): (childId: string, sessionFile: string) => Promise<OwnSession>

// team_lead_oversight/oversight_host.ts, on OversightHost
ownSession(childId: string): Promise<OwnSession | undefined>
```

`GET /api/conversation/<id>?ownAfter=<n>` adds `own` for a team lead view. The
field `entries` stays as it is. The list route `GET /api/conversations` does not
read a session file.

Rules of the reader:

- Each read goes through `stop_delivery/session_read.ts`, the safe read of the
  first plan. Slice 9 adds a start line to it. The open stays the same:
  `dd iflag=nofollow,nonblock`, on a normal file only. A link or a pipe at that
  path gives no content. No other code opens a session file.
- It keeps, for each team lead, the count of whole lines, the last line, and the
  entries. The next read starts at the last line. If that line differs, it reads
  the whole file again. A part line at the end waits for the next read.
- Reads of one team lead run one after the other.
- A `message` entry gives entries. A user message gives `input`. A text block of
  an assistant gives `assistant`. A tool call block gives `tool-call`. A tool
  result gives `tool-result`. Thinking blocks and other entry types give nothing.
- `n` counts from 1 in file order, so a number does not change while the file
  only grows.
- A failed read keeps the known entries and sets `note`.
- The route applies `redact` to each text and tool name. It cuts no text. It
  returns at most the newest 500 entries, and `note` says so when it drops some.

The page shows two sources for a team lead: "Own session" (default) and
"Orchestrator entries". The link is `#conv=<id>&src=own&entry=<n>`. A link with
an `entry` and no `src` opens the orchestrator entries, as today.

### Slice 10

```ts
// stop_delivery/session_stats.ts (new)
export type SessionStats = {
  percent: number | null
  window: number | null
  cost: number | null
}
export function sessionStatsOf(data: unknown): SessionStats

// stop_delivery/team_lead_route.ts, on TeamLeadRoute, both optional
export type LeadActivity = {
  live: boolean
  busy: boolean
  since?: number
  text?: string
}
activity?(childId: string): LeadActivity | undefined
stats?(childId: string): Promise<SessionStats | null>

// team_lead_state/team_lead_status.ts (new), pure
export type TeamLeadStatusName = "working" | "stopped" | "done" | "lost link" | "unknown"
export function teamLeadStatus(facts: {
  activity?: LeadActivity
  stopRead: boolean
  readStatus?: string | null
  readFailedAt?: number
  lastStopAt?: number
  startedAt: number
}): { status: TeamLeadStatusName, since: number | null }

// team_lead_state/team_lead_state.ts, added to TeamLeadState
line?: string
stats?: SessionStats & { at: number }
// updateTeamLead comes from E1. It reads and writes one entry in one commit.

// engineer_channels/web_page_state.ts
export type StateTeamLead = {
  id: string
  task: string
  status: TeamLeadStatusName
  since: number | null
  line: string
  context: { percent: number, window: number | null } | null
  cost: number | null
  lastActivity: number | null
  openItems: number
}
```

The status rules apply in this order:

1. No activity from the route: `unknown`.
2. Live and in a run: `working`, since the run started.
3. The last stop read failed: `unknown`.
4. Pi settled after the last read stop: `stopped`, since it settled.
5. The newest Reading says done: `done`, since that stop.
6. Not live: `lost link`, since the process ended, else since the last stop.
7. No stop read yet: `unknown`.
8. Else: `stopped`, since the last stop.

The route sets `busy` when it writes the first task and at `agent_start`. It
clears `busy` at `agent_settled` and at a process end. It keeps the newest
assistant text from each `message_end` event.

The route asks `get_session_stats` with a request `id`, and matches the answer by
that `id`. It waits at most 10 seconds. An answer with `success: false`, or no
answer, gives `null`. After that the route does not ask that process again. Pi
1.11.0 answers an unknown command with `success: false` and the error
`Unknown command: <type>`. This was checked with the local Pi.

`sessionStatsOf` accepts finite numbers only. A missing `contextUsage`, or a
`null` percent, gives no context. A cost of 0 with tokens above 0 gives no cost.

The host asks for stats at each stop, beside the stop read, and saves them with
the line. The line is the first line of the newest text that is not empty
(interaction design, P7). The host redacts the whole text first, and then cuts
the line at 160 characters. A
`lost link` line starts with `Last words: `. With no text, the line is
`No stop was read yet.`

`webPageState` reads memory and the store only. It starts no command on the team
lead machine.

Each change of an entry uses `updateTeamLead` of E1. A whole-entry write can lose
a sent steer that another writer added.

The row shows the badge "n need you" and the status badge. The order is: rows
with open items, then `stopped`, `working`, `lost link`, `unknown`, `done`. The
newest activity comes first inside a group.

## Slice Decomposition

1. **Slice 9** shows the own session: the reader, the route field, the page
   source switch, and the button "Open the session of <id>". It needs E1 slice 2.
2. **Slice 10** shows the status: route activity and stats, the pure status rule,
   the saved line and stats, the state route, and the row. It needs E1 slice 3.

## Test Plan

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

| Slice | Test files | What they assert |
|---|---|---|
| 9 | `conversation_view/own_session_entries.test.ts` | Entry kinds and order, no thinking, only new lines on a later read, a changed file, a part line, a link and a pipe |
| 9 | `conversation_view/conversation_route.test.ts` | `own` with redaction before the cut, the page token, and the note on a failed read |
| 9 | `engineer_channels/web_page/conversation_pane.test.ts` | The source switch, the filter, the link, and markup shown as text |
| 10 | `team_lead_state/team_lead_status.test.ts` | Each of the eight rules |
| 10 | `stop_delivery/session_stats.test.ts`, `rpc_team_lead_route.test.ts` | The request and answer by `id`, a refusal, no answer, bad data |
| 10 | `engineer_channels/web_gateway.test.ts`, `page_view.test.ts` | The row fields, the order, and no command at a state read |

The tests of the reader use a port that runs real programs in a temporary folder.
They need Linux, because they use GNU `dd` and `mkfifo`. The fake port of
`test_support/process_port.ts` knows only the commands that the earlier slices
use.

## Risks & Open Questions

- **The session folder is writable in the sandbox.** A team lead can put a link at
  its session file. Slice 7 of `openrig-borrowings` repairs the reads that exist
  today, and slice 9 reads through the same code.
- **A restored team lead has no process** until the first steer (E1). Its row
  shows `lost link`, and its context and cost are the saved values. After each
  host restart, many rows show `lost link`.
- **A team lead can forge its figures.** Its tools share a process space with Pi,
  and it can write its session file. The stats and the line are for display only.
  The gate never reads them.
- **Cost may miss sub agents.** Pi adds the usage that a tool reports. It is not
  checked that the sub agent extension reports it.
- **The redactor matches exact text.** A team lead that encodes a value shows it.
  A value that changed after the host started, and that no start named, shows.
- **Poll time.** Each poll of an open own session starts one process over pi-env.
  `tail` reads the whole file on that machine. The design ADR aborts if this makes
  the page too slow. Slice 9 records the time of a poll on a large file.
- **Route R1** (Durable team leads) is not used by the oversight host. It has no
  session file, so it gets no own session.
- The E1 saved `task` is model text. The row shows it through `textContent`.
