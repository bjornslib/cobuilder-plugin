# Web page, openrig-borrowings: Interaction Design Specification

**Version:** 1.3
**Date:** 2026-12-27
**Author:** drafted by an agent for Gate 2b. Not yet approved.
**Product document:** `01-product.md`

---

## 1. Overview

This document fixes what the new parts of the web page do over time. The page is the engineer channel of the Durable host.
It carries over the version that the engineer approved on the earlier design. Version 1.1 added these changes for
the board code and the grant rule:

- The page has a Board tab, so it gets five tabs.
- Items with no team lead exist today: a held Board post.
- A new item kind, grant, waits for a press.
- An answer holds the item text made inert, as the built grant rule does.

Version 1.2 starts from the end state of board E8 and E9. It adds no screen. It adds the cases of a studio stop and
of a blocker that needs the engineer (Section 7.2).

Version 1.3 applies the decisions of 2026-12-27. The Settings tab reads and writes one config file and shows where each
value comes from (ADR-0060). With team leads on the machine of the host, the page listens on a Unix socket. The command
of board slice 38 opens it on the laptop at the same browser address.

It covers six screens. Five have a mockup in `./mockups/`. The grant item has no mockup.

| Screen | Mockup | Slices |
|---|---|---|
| Grant item | none | 7 |
| Settings tab | `web-settings.html` | 17 to 19 |
| Open and closed items | `items.html` | 20 to 22, 29 |
| Day report | `day-report.html` | 23 and 24 |
| Team lead row and own session | `team-lead.html` | 25 to 28 |
| Team file card | `team-file-card.html` | 30 and 31 |

The new parts use the colour variables, the monospace type, and the three columns of `web_page/page_style.css`.
The engineer accepted `web-settings.html`. This document does not change its layout. The mockup does not show the source
line of a value or a save that the host refuses for a changed file.

### 1.1 Core Design Principles

1. **Nothing waits out of sight.** An open item shows on the Work view until it closes, whichever team lead is selected.
2. **Code states facts.** The page shows each state, count, and reason as the host sends it. It never computes a verdict.
3. **A failed read is never quiet.** A missing source shows as a fault or as "unknown", never as zero.
4. **Team lead text is data.** The page inserts it as text only, redacted, and marks it apart from the page's own words.
5. **A grant comes before its button.** The person passes each name that a job gets before the control that starts it.

### 1.2 Choices of the page

Each row is a choice of this design. The mockups show it.

| ID | Choice |
|---|---|
| P1 | The top pane lists the items of the selected team lead first, then "Other team leads". Today it lists the selected team lead only. |
| P3 | The answer that the page sends holds the item number, the typed text, and the item text made inert. Section 7.1 gives the reason. |
| P5 | Closed items are closed by default, hold every team lead, and run newest first. |
| P6 | Day report is a fourth tab. It opens on today. It reads once, and does not poll. |
| P7 | The one line of a team lead is the first line of its newest message, redacted. The contract names no source. |
| P8 | A team lead conversation opens on "Own session" (slice 25, epic E7). Until then it shows its lead thread, with no source switch. |
| P9 | The team file dialog puts the names above the goal. Start this job sits after the goal. |
| P10 | A silent stop is an item of kind `question`, with the label "Silent stop". |
| P11 | This plan adds no phone layout. Each new part fits in 390 px. The page has no phone layout today. |
| P12 | A grant item shows the whole task, then each secret name and the repo, then Answer, Allow, and Deny. |

---

## 2. Information Architecture

### 2.1 Navigation Structure

```
priority.dev
|-- Work (current default)
|   |-- Team leads: Start from a team file, team lead rows, Open the session
|   |-- Since you last looked: open items, other team leads, closed items
|   |-- Conversation with the orchestrator
|   `-- Done on its own
|-- Conversations
|   |-- Orchestrator
|   `-- Team lead: its lead thread (slice 25 adds Own session | Orchestrator entries)
|-- Board (board E6, unchanged)
|-- Day report
|   `-- One report for each day
`-- Settings
    |-- Models for new sessions
    |-- Repos for this orchestrator
    `-- Changes
Team file dialog (over the Work view)
```

The address fragment holds the target, as `#tl=`, `#conv=`, and `#board` do today. New forms are `#item=<n>`, `#day=<yyyy-mm-dd>`, and `src=own` on `#conv=`.

### 2.2 Data Model

| Entity | Fields that the page shows | Source |
|---|---|---|
| Open item | number, kind, label, level, childId, time, text, reason, verdict | `GET /api/state` |
| Grant item fields | task, secret names with "named before", repo | `GET /api/state` |
| Closed item record | the item, closing reason, time, answer text | `GET /api/items/closed` |
| Day report | time span, sections, unread sources, delivery record | `GET /api/day/<date>` |
| Team lead | childId, task, state, age, one line, context, cost, checkResult, open items | `GET /api/state` |
| Session entry (slice 25) | number, kind, tool, text, time | `GET /api/conversation/<id>` |
| Thread entry | number, kind, author, name, text, time, reading of a stop | `GET /api/conversation/<id>` |
| Team card | name, description, goal, repo, token name, secret names, model and its source, hash | `POST /api/team-file` |
| Config values | three model names and the repos, each with its source, the cause of a refused file, the file hash | `GET /api/state`, `POST /api/settings` |

A closing reason is `allowed`, `denied`, `answered`, `withdrawn`, `overtaken`, or `team lead ended`.
An item belongs to one team lead or to none. An item with none lists under "Other team leads".
The host gives each item a number and an action hash. An answer sends the number. A press sends the hash.

### 2.3 Declared Defaults

| Setting | Default value | Alternatives | Declared where |
|---|---|---|---|
| Theme | Dark, the current page | None | `page_style.css` |
| View at load | Work, or the view of the fragment | Conversations, Board, Day report, Settings | `page_view.js` |
| Closed items | Closed | Open | P5 |
| Day of the report | Today | Each earlier day | P6 |
| Source of a team lead conversation | Own session | Orchestrator entries | P8, slice 25 |
| Entry kind filter | all | Each kind | existing |
| Team file dialog | Absent | Open | P9 |
| Model fields | The value of the config file, else blank, with the source in use | Any listed model | ADR-0060 |
| Repo list | Empty, which limits nothing | One repo or more | ADR-0060 |
| Day report send time | A host flag. The page does not set it | None on the page | `01-product.md`, carried default |
| Silent stop time | 30 minutes, in the host | None on the page | `01-product.md`, carried default |

The declared order of team lead rows is: with open items, stopped, working, lost link, unknown, done. Inside a group the newest activity is first.

---

## 3. States

### 3.1 Screen States

| Screen and state | Trigger | What the person sees |
|---|---|---|
| Any, loading | Page load | Skeleton lines, as today |
| Any, host down | No answer for --hold-heartbeat | The current host banner. The last data stays. Buttons that send are inert |
| Any, refused token | The host answers 401 | The current page gate. It also closes the team file dialog |
| Items, empty | No open item | "Nothing needs you." The closed list stays |
| Items, populated | One open item or more | Cards in the order N0, N1, N2, then oldest first. A grant item and a held post show with every team lead |
| Items, more than fits | Many items | The top pane scrolls |
| Day report, loading | A day is selected | Title and skeleton |
| Day report, quiet | No record in the span, all sources read | "A quiet day. All sources were read." |
| Day report, partial | A source was not read | Red block at the top. The report says it is not complete |
| Day report, no report | No report for the day | "No report for this day." |
| Day report, error | The request fails | "The report did not load." and Retry |
| Team leads, empty | No team lead | "No team leads yet. Give the orchestrator a goal." as today |
| Own session, error (slice 25) | The file is not readable | The cause, and Orchestrator entries stay |
| Settings, unsaved | A field or the list differs | "Not saved yet" |
| Settings, saved | The host confirms | "Saved." and one new line under Changes |
| Settings, file refused | The config file has an unknown field or a wrong type | The cause at the top of the tab. Save is inert |
| Team file, error | The loader refuses | The exact reason. Nothing started |

### 3.2 Component States

#### ViewTabs

The five tabs: Work, Conversations, Board, Day report, Settings.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Border `--border`. | Yes | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `selected` | Border and text `--accent`. `aria-pressed` is true. | No | Not applicable |
| `disabled` | Not applicable. A tab is always usable, also with the host down. | No | Not applicable |
| `loading` | Not applicable. The view shows its own loading state. | No | Not applicable |
| `error` | Not applicable. The view shows its own error. | No | Not applicable |
| `empty` | Not applicable. A tab always has its label. | No | Not applicable |
| `transient` | Not applicable. A tab has no temporary change. | No | Not applicable |

#### ItemCard

One open item of kind gate, question, process exit, board post, or grant.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Border `--status-warn`. Kind, number, and level at the left, time at the right. Then the text and the actions. A DENY and a process exit use `--status-error`. A grant item adds its names and repo above the actions. | Yes | Not applicable |
| `selected` | An open answer box. The box replaces the actions. | No | Not applicable |
| `disabled` | The host is down. Each button in the card is inert at half opacity. | No | Not applicable |
| `loading` | A press or a send runs. The buttons are inert and the sent button reads "Sending…". | No | Starts when the person presses a button. Ends when the host answers, or --hold-send-timeout ends. |
| `error` | Red line: "Not sent. Try again." The typed text stays. | No | Not applicable |
| `transient` | A stale Allow of a gate item: "The Reading changed, so nothing was sent." Only Answer and Dismiss stay. A failed Allow of a grant item: the cause, and the actions stay. | No | Not applicable |
| `hover` | Not applicable. The card is not a control. Its buttons are. | No | Not applicable |
| `focus-visible` | Not applicable. Focus lands on the buttons inside the card. | No | Not applicable |
| `pressed` | Not applicable. The card is not a control. | No | Not applicable |
| `empty` | Not applicable. An item with no text is not opened by the host. | No | Not applicable |

#### ItemAction

Answer, Allow, Deny, Dismiss, and Send on an item.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Border `--border`. | Yes | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `disabled` | The host is down. Send is also inert while the box is blank. | No | Not applicable |
| `loading` | The label reads "Sending…". | No | Starts when the person presses Send, Allow, or Deny. Ends when the host answers, or --hold-send-timeout ends. |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |
| `error` | Not applicable. The item card shows the error. | No | Not applicable |
| `empty` | Not applicable. Each button has a label. | No | Not applicable |
| `transient` | Not applicable. The item card holds the stale note. | No | Not applicable |

#### ClosedItems

The disclosure "Closed items (n)" and its rows.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Closed. One line with a triangle, the label, and the count. | Yes | Not applicable |
| `hover` | Label turns `--foreground`. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `selected` | Open. Each row shows the reason, number, text, answer, and time. Newest first. | No | Not applicable |
| `loading` | One skeleton line under the label. | No | Starts when the person opens the list. Ends when the rows arrive, or --hold-send-timeout ends. |
| `error` | "The closed items did not load." and a Retry button. | No | Not applicable |
| `empty` | "No item is closed yet." | No | Not applicable |
| `disabled` | Not applicable. The list is readable with the host down, from the last read. | No | Not applicable |
| `transient` | Not applicable. A new row appears with no animation. | No | Not applicable |

#### DayButton

One day in the left list of the Day report view.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Day name and date. Under it "so far today", "sent 07:00", or "not sent". | Yes | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `selected` | Border `--accent`, surface `--surface-selected`, `aria-current` true. Today is selected first. | No | Not applicable |
| `empty` | A day with no report is selectable. The body says so. | No | Not applicable |
| `disabled` | Not applicable. A day is always selectable. | No | Not applicable |
| `loading` | Not applicable. The report body shows the load. | No | Not applicable |
| `error` | Not applicable. The report body shows the error. | No | Not applicable |
| `transient` | Not applicable. The list has no temporary change. | No | Not applicable |

#### ReportBody

The report of one day, built by code.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Title, time span, delivery line, summary, then seven sections with a count in each heading. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. The body is a keyboard scroll region. | No | Not applicable |
| `loading` | Title and skeleton lines. | Yes | Starts when the person selects a day or presses Read again. Ends when the report arrives, or --hold-send-timeout ends. |
| `error` | "The report did not load." and a Retry button. No counts show. | No | Not applicable |
| `empty` | A quiet day: "A quiet day. All sources were read." Each section says what did not happen. | No | Not applicable |
| `transient` | A partial read: a red block first, "n sources could not be read.", with each source and its cause. | No | Not applicable |
| `hover`, `pressed`, `selected`, `disabled` | Not applicable. The element holds text only. | No | Not applicable |

#### RecordLink

The link from a report line or a session entry to its record.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Underlined text in `--accent`. | Yes | Not applicable |
| `hover` | Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `error` | The target is gone: the target view says "This record did not load." | No | Not applicable |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |
| `disabled` | Not applicable. A line with no record shows no link. | No | Not applicable |
| `loading` | Not applicable. The target view shows its load. | No | Not applicable |
| `empty` | Not applicable. A link always has a label. | No | Not applicable |
| `transient` | Not applicable. A link has no temporary change. | No | Not applicable |

#### TeamLeadRow

One team lead: name, needs you badge, state with age, one line, context, cost, and check.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Line 1: name and, with open items, "n need you". Line 2: state with age. Line 3: one line of text, at most 2 rows. Line 4: context bar and cost. Line 5: check. | Yes | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `selected` | Border `--accent`, surface `--surface-selected`, `aria-current` true. | No | Not applicable |
| `loading` | Two skeleton rows before the first state read. | No | Starts when the page loads. Ends when the first state read ends. |
| `error` | State "lost link since HH:MM" in `--status-error`. | No | Not applicable |
| `empty` | State "unknown" in italic. "No stop was read yet." "context unknown" and "cost unknown". | No | Not applicable |
| `disabled` | Not applicable. A team lead can always be viewed. | No | Not applicable |
| `transient` | Not applicable. A new state replaces the old one at the next read, with no flash. | No | Not applicable |

#### OpenSessionLink

"Open the session of <id>", under the selected row.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Full column width. | Yes | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |
| `disabled` | Not applicable. It exists only with a selected team lead. | No | Not applicable |
| `loading` | Not applicable. The Conversations view shows its load. | No | Not applicable |
| `error` | Not applicable. The Conversations view shows the error. | No | Not applicable |
| `empty` | Not applicable. It has a label. | No | Not applicable |
| `transient` | Not applicable. It has no temporary change. | No | Not applicable |

#### SourceSwitch

Slice 25 work (epic E7). "Own session" or "Orchestrator entries" for a team lead conversation.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | The choice that is not current: border `--border`. | No | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `selected` | Current choice: border and text `--accent`, `aria-pressed` true. "Own session" is current first. | Yes | Not applicable |
| `disabled` | Not applicable. Both sources are always selectable. | No | Not applicable |
| `loading` | Not applicable. The entries show the load. | No | Not applicable |
| `error` | Not applicable. The entries show the error. | No | Not applicable |
| `empty` | Not applicable. Each choice has a label. | No | Not applicable |
| `transient` | Not applicable. It has no temporary change. | No | Not applicable |

#### SessionEntries

Slice 25 work (epic E7). The entries of the own session of a team lead, redacted, as data.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Each entry: kind, tool, time, number link, then the text. A redacted value shows as `[secret:NAME]`. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. The list is a keyboard scroll region. | No | Not applicable |
| `selected` | The entry that a link named: left rule `--accent`, `aria-current` true. | No | Not applicable |
| `loading` | Skeleton lines. | Yes | Starts when the person opens the conversation or changes the source. Ends when the entries arrive, or --hold-send-timeout ends. |
| `error` | "The session file could not be read." and the cause. Orchestrator entries stay available. | No | Not applicable |
| `empty` | "No entries to show." | No | Not applicable |
| `transient` | A new entry is added at the end. The scroll position holds unless it is at the end. | No | Not applicable |
| `hover`, `pressed`, `disabled` | Not applicable. The element holds text only. | No | Not applicable |

#### ThreadEntries

The lead thread of a team lead, redacted, as data, with its gate, authorization, and attention entries. Built in slice 3, and all that a team lead conversation shows until slice 25. Slice 25 shows it as "Orchestrator entries".

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Each entry: kind, author, name of a team lead, time, number link, then the text. A stop says "reading the stop", "stop read", or "stop not read: <cause>". A redacted value shows as `[secret:NAME]`. | No | Not applicable |
| `selected` | The entry that a link named: left rule `--accent`, `aria-current` true. | No | Not applicable |
| `error` | "The entries did not load." | No | Not applicable |
| `empty` | "No entries to show." | Yes | Not applicable |
| `transient` | An open pane reads again. A new entry and a changed reading state show. | No | Not applicable |
| `hover`, `pressed`, `focus-visible`, `disabled`, `loading` | Not applicable. The element holds text and number links only. | No | Not applicable |

#### TeamFileButton

"Start from a team file…" at the top of the team lead column.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Full column width. | Yes | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `disabled` | The host is down. | No | Not applicable |
| `loading` | Reads "Reading the file". Inert. | No | Starts when the person picks a file. Ends when the host returns a card or a fault, or --hold-long-timeout ends. |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |
| `error` | Not applicable. The dialog shows the load error. | No | Not applicable |
| `empty` | Not applicable. It has a label. | No | Not applicable |
| `transient` | Not applicable. It has no temporary change. | No | Not applicable |

#### TeamFileDialog

The card of one team file in a modal dialog.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Absent. After a good load: description, "This job gets", the whole goal, file name and hash, then Start this job. | Yes | Not applicable |
| `focus-visible` | Focus starts on the title, never on Start this job. | No | Not applicable |
| `loading` | The card stays. Start this job reads "Starting…". | No | Starts when the person presses Start this job. Ends when the host answers, or --hold-long-timeout ends. |
| `error` | Load fault: "The file did not load." with the exact reason. Start fault: "The job did not start." with the reason. | No | Not applicable |
| `empty` | A file with no repo and no secret: the list shows the model only, or "Nothing besides the goal." | No | Not applicable |
| `transient` | "Job started. The team lead <id> is working." It stays until the person closes it. | No | Not applicable |
| `hover`, `pressed` | Not applicable. The dialog is not a control. | No | Not applicable |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |
| `disabled` | Not applicable. The buttons hold the inert state. | No | Not applicable |

#### StartJobButton

"Start this job", after the goal, in the scroll flow of the card.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Border and text `--accent`. | Yes | Not applicable |
| `hover` | Surface `--surface-selected`. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `disabled` | The host is down. | No | Not applicable |
| `loading` | Reads "Starting…". Inert, so one card starts one job. | No | Starts when the person presses it. Ends when the host answers, or --hold-long-timeout ends. |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |
| `error` | Not applicable. The dialog shows the fault. | No | Not applicable |
| `empty` | Not applicable. It has a label. | No | Not applicable |
| `transient` | Not applicable. The dialog shows the result. | No | Not applicable |

#### ModelField

The model name for the orchestrator, team leads, or sub agents.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | The value of the config file, or blank. A source line names the value in use and where it comes from: config file, flag, variable, `.env` file, or default. A help line states when a change applies. | Yes | Not applicable |
| `hover` | Border lifts. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `disabled` | Sub agents only, on a host with no sandbox: "Needs a host with the sandbox." | No | Not applicable |
| `loading` | Skeleton before the first read. | No | Starts when the person opens Settings. Ends when the settings arrive. |
| `error` | Border and help line `--status-error` with the cause from the host. | No | Not applicable |
| `empty` | Blank. The config file sets no value, and the source line names what the host uses. | No | Not applicable |
| `pressed` | Not applicable. A text field has no press state. | No | Not applicable |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |
| `transient` | Not applicable. The save note shows the result. | No | Not applicable |

#### RepoList

The repos of the orchestrator, with Add repo and Remove.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | A source line that names the config file. One row for each repo with Remove. Then an "owner/name" field and Add repo. | Yes | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `disabled` | The host is down. Save is inert, but the person can still edit the list. | No | Not applicable |
| `loading` | Skeleton rows. | No | Starts when the person opens Settings. Ends when the settings arrive. |
| `error` | "Write the repo as owner/name" under the field. | No | Not applicable |
| `empty` | "No repo in the list, so the list limits nothing. A task still needs your message to name its repo." | No | Not applicable |
| `transient` | The note "Not saved yet" after an add or a remove. | No | Not applicable |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |

#### SaveSettings

"Save settings" and its status note.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Border and text `--accent`. | Yes | Not applicable |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable |
| `pressed` | The browser press style only. | No | Not applicable |
| `disabled` | The host is down. | No | Not applicable |
| `loading` | Reads "Saving…". Inert. | No | Starts when the person presses Save settings. Ends when the host answers, or --hold-long-timeout ends. |
| `error` | Note: "Not saved." and the cause. For a changed file, the note says that the config file changed. Untouched fields then show the new values. Every typed value stays. | No | Not applicable |
| `transient` | Note "Saved." for --hold-ack, then the note is blank. | No | Starts when the host confirms the save. Ends when after --hold-ack, or at the next edit. |
| `selected` | Not applicable. The control holds no choice. | No | Not applicable |
| `empty` | Not applicable. It has a label. | No | Not applicable |

### 3.3 Visibility Gating

| Control | Renders when | Removed when |
|---|---|---|
| Allow and Deny | An open gate, board post, or grant item with no open answer box | The box opens, or the Allow is stale |
| Names and repo block | An open grant item | The item closes |
| Dismiss | A question or process exit item, and a gate item after a stale Allow | The item closes |
| Answer box | The person presses Answer | Escape, or the host takes the answer |
| "Other team leads" | An open item is not of the selected team lead | No such item |
| "n need you" badge | The team lead has an open item | It has none |
| Check line | The job has a `Check:` line | The job has none |
| "Test files changed" | The team lead changed a test or script file | No change |
| Open the session | A team lead row is selected | No selection |
| Source switch (slice 25) | The chosen conversation is a team lead | The orchestrator conversation |
| Message, report, and stop filters | The chosen conversation is a team lead | The orchestrator conversation |
| Unread sources block | The report names a source | All sources were read |
| GitHub token row | The team file names a repo | No repo |
| Repo row and secret rows | The file names them | It does not |
| Start this job | The card loaded and no job started from it | Load error, start fault, or started |

A control that is inert stays visible. The host down state makes a control inert, and never removes it.

---

## 4. Transitions

### 4.1 Transition Table

| Trigger | From | To | Duration | Easing | Guard or reset |
|---|---|---|---|---|---|
| State read holds a new item | absent | ItemCard default | `--motion-none` | none | The focused field keeps focus and text |
| Press Answer | ItemCard default | selected, box open | `--motion-none` | none | Focus moves to the field |
| Escape in the field | box open | ItemCard default | `--motion-none` | none | Focus returns to Answer |
| Press Send, Allow, Deny, or Dismiss | ItemCard | loading | `--motion-fade` | ease-out | The host must be up |
| Host takes it | loading | absent, closed record | `--motion-none` | none | The count in the closed label rises |
| Host does not answer | loading | error | `--motion-fade` | ease-out | The typed text stays |
| Allow is stale | loading | transient | `--motion-fade` | ease-out | Only Answer and Dismiss stay |
| A fact closes the item | ItemCard | absent, closed record | `--motion-none` | none | If its box holds text, keep the card and say the item closed |
| Press "Closed items" | default | loading, then selected | `--motion-none` | none | Press again to close |
| Select a day | ReportBody any | loading | `--motion-none` | none | A late answer for another day is dropped |
| Report arrives | loading | default, empty, or transient | `--motion-fade` | ease-out | Partial wins over quiet |
| Select a team lead row | row default | row selected | `--motion-none` | none | The top pane follows, as today |
| Press Open the session (slice 25) | Work view | Conversations, own session | `--motion-none` | none | Back returns to Work |
| Change the source (slice 25) | entries default | loading | `--motion-none` | none | The kind filter returns to all |
| Pick a team file | TeamFileButton default | loading | `--motion-fade` | ease-out | The same file can be picked again |
| Card or fault arrives | loading | dialog default or error | `--motion-pane` | ease-out | Focus moves to the title |
| Press Start this job | dialog default | loading | `--motion-fade` | ease-out | One press only |
| Host confirms | loading | transient | `--motion-fade` | ease-out | The new row appears at the next read |
| Press Close or Escape | dialog | absent | `--motion-pane` | ease-in | Ignored while loading. Focus returns to the button |
| Press Save settings | SaveSettings default | loading | `--motion-fade` | ease-out | Fields stay editable |
| Host saves | loading | transient | `--motion-fade` | ease-out | After --hold-ack the note clears |
| Host refuses | loading | error | `--motion-fade` | ease-out | The next edit clears the field error |

### 4.2 Timing Tokens

| Token | Value | Used for |
|---|---|---|
| `--motion-none` | 0 ms | Data changes. The page does not animate them |
| `--motion-fade` | 200 ms | Colour and status changes, as today |
| `--motion-pane` | 180 ms | Dialog open and close |
| `--motion-skeleton` | 1500 ms | Skeleton pulse |
| `--hold-poll` | 2000 ms | Wait between state reads, as today |
| `--hold-heartbeat` | 15000 ms | Silence before the host reads as down, as today |
| `--hold-send-timeout` | 10000 ms | Wait for a send or a load |
| `--hold-long-timeout` | 90000 ms | Wait for a settings save, a team file load, or a team file start |
| `--hold-ack` | 1800 ms | Dwell of "Saved." |

The age of a state is computed at each state read. It reads "2 min", "1 h", or "since HH:MM". No separate timer runs.

---

## 5. Interaction Flows

### 5.1 Answer a question

**User goal:** answer an open item so that the work goes on.

**Entry condition:** an open item shows on the Work view, and the host is up.

**Flow:**

1. The person presses Answer.
2. The page opens an empty box.
3. The person types and presses Send or Enter.
4. The host takes the answer and closes the item as `answered`.
5. The row appears under Closed items. Closed items come with slice 21.

**Edge cases:**

- If the send fails, the box keeps its text and its request id, and a retry sends one input.
- If the item closed before the send, the page says so and keeps the text for a copy.
- Dismiss of a process exit item closes each open item of that team lead as `team lead ended`.

### 5.2 Press Allow or Deny

**User goal:** decide a steer, a Board post, or a start that waits.

**Entry condition:** an open gate, board post, or grant item.

**Flow:**

1. The person presses Allow or Deny. For a grant item, he can also send `/allow <code>` on Telegram.
2. The host does the held act, or does nothing.
3. The item closes as `allowed` or `denied`.

**Edge cases:**

- If the Reading changed, nothing is sent and the card says so.
- Allow on a grant item starts one team lead with the names on the card. It closes as `allowed`.
- Deny on a grant item starts nothing. It closes as `denied`.
- A second press on a grant item starts nothing.
- If the orchestrator sends a new steer to the team lead first, the host closes the item as `overtaken`.
- A new stop alone closes no gate item. It closes a silent stop item as `overtaken`.

### 5.3 Read a day

**User goal:** learn what happened and what waits.

**Entry condition:** the Day report tab is open.

**Flow:**

1. The page asks for the report of today.
2. The person reads the unread sources first, if any, then the sections.
3. The person presses a record link. The page opens the item, the entry, or the session.

**Edge cases:**

- If one source fails, its lines are absent and the report names the source. A count from that source does not read as complete.
- If the person presses Read again, the page replaces the report and keeps the scroll position.
- A past report does not change. A link to a removed record says that the record did not load.

The sections are, in order: Waits for you, Sent without you, Held back, Reported done (not checked), Your decisions, Still open, What ran.

### 5.4 Read what a team lead did

Slice 25 work (epic E7). Until then the person selects the team lead on the Conversations view and reads its lead thread: each message, report, and stop, in order, with its author.

**User goal:** check the own work of a team lead.

**Entry condition:** a team lead exists.

**Flow:**

1. The person selects a row and presses Open the session.
2. The page shows the own session, redacted.
3. The person filters by kind or follows an entry link.

**Edge cases:**

- If the host sends only the newest part of a long session, a first line says so.
- A long tool result wraps and shows in full, as entries do today.
- An unreadable session file shows the cause, not an empty list.

### 5.5 Start a job from a team file

**User goal:** start the same job as a colleague.

**Entry condition:** the host is up.

**Flow:**

1. The person presses Start from a team file and picks a file.
2. The page sends the file text. The host returns a card and a hash.
3. The person reads the names and the whole goal.
4. The person presses Start this job. The page sends the text and the hash.
5. The host starts one team lead. The dialog names it.

**Edge cases:**

- A bad file gives the exact reason. Nothing starts.
- A hash that does not match gives "The job did not start." The person loads the file again.
- A repo outside the list, or an unlisted model, refuses the card with its name.
- A name longer than 32 characters fails at load.
- A secret that the vault does not hold fails the start with its name.
- If the host does not answer a start within `--hold-long-timeout`, the page says: "The host did not answer. Check the team leads before you press again."

### 5.6 Change the settings

**User goal:** set models and repos for new sessions.

**Entry condition:** the Settings tab is open.

**Flow:**

1. The person edits a field, adds a repo, or removes a repo.
2. The note reads "Not saved yet".
3. The person presses Save settings.
4. The host checks each model and writes the config file, or writes nothing.

**Edge cases:**

- A state read never overwrites a field that differs from the saved value.
- A tab change keeps the unsaved values until the page reloads.
- A model that the list does not hold is refused at its field with the cause.
- If the file changed since the page read it, nothing is written. The person checks the new values and saves again.
- A save keeps the comments of the file.
- The page never takes or shows a key.

---

## 6. Component Specifications

### 6.1 Item card

**Dimensions:** the full width of the top pane. **Position:** in the list under the summary.

A grant item:

```
| Grant #15 [N2]                               11:48 |
| the whole task of the orchestrator, as data        |
| secret NPM_TOKEN   you named it before             |
| secret DEPLOY_KEY  you never named it              |
| repo example-owner/example-repo                    |
| [Answer…] [Allow] [Deny]                           |
```

The task wraps and shows in full. It has no scroll of its own.

A gate, question, or process exit item:

```
| ASK, steer gate #14 [N0]                    11:42 |
| text of the item, data in a quoted block          |
| reason                                            |
| [Answer…] [Allow] [Deny]                          |
```

The kind line reads "ASK, steer gate", "DENY, steer gate", "Board post", "Grant", "Question", "Silent stop", or "Process ended".
A team lead follows the kind when the item has one.
A gate, board post, or grant item offers Answer, Allow, and Deny. A question and a process exit offer Answer and Dismiss.

### 6.2 Closed item row

Three columns: reason in 118 px, number and text, time. The answer or the fact sits under the text.

### 6.3 Day report

Two columns: the day list in 250 px and the report, at most 900 px wide.
Each line holds a time, a text, a record link, and an optional second line.

### 6.4 Team lead row

The row stays in the left column: 250 px, or 190 px between 768 and 1099 px.
The state is a line of its own, so it does not wrap beside the name.
The context bar is 44 px wide and always carries its percentage in text.

### 6.5 Team file dialog

At most 680 px wide, with a margin of 24 px above and below. In a narrower window it fills the width.
The title bar holds Close and stays. The body scrolls. Start this job is the last control of the body.

### 6.6 Settings

As `web-settings.html`: a form column and a Changes column of 300 px. Under 720 px they stack. Each field and the repo
list have a source line.

---

## 7. Error States and Edge Cases

### 7.1 Model text must not become a grant

**Scenario:** the answer to an item quotes the item text, and a model wrote that text.

**Handling:** as built, each `secret:` and `repo:` word of the item text and of the team lead id gets a space before its colon (P3). So only the typed
words can give a name. A grant item shows its names from fields of the host, not from the task text. A forwarded or bot Telegram message is not an input
of the engineer, so it gives nothing. Slices 6 and 7 test these rules.

### 7.2 Cases to Check

| Case | Handling |
|---|---|
| No data | Each screen has an empty state in Section 3.1 |
| Partial data | "unknown" for context, cost, or state. A named unread source in the report |
| More data than fits | The owner in Section 11.3 scrolls. Long words wrap |
| Network failure | Host banner, inert buttons, typed text stays |
| Validation failure | Field error in Settings. Exact reason for a team file |
| Two tabs or Telegram answer first | The item leaves. A second press gets "unknown" and the page reads again |
| Permission | A 401 shows the page gate |
| Deleted while open | "This record did not load." |
| Duplicate | One request id for each answer. Start this job goes inert at the first press |
| Forwarded Telegram message | The orchestrator reads it with its `secret:` and `repo:` words inert. It gives nothing and answers no item |
| Older Pi | "context unknown" and "cost unknown" |
| The studio stops | The host banner, as for any host that is down. After the start, the open command of board slice 38 forwards again |
| The config file changed on disk | The next state read shows the new values in untouched fields |
| A save over a changed file | Nothing is written. The note says that the config file changed |
| After a studio start | A team lead that was not done reads "lost link" until a press or a steer starts it. A done one reads "done" |
| An item is open again after a studio stop | It shows as a normal open item. The person decides again |
| A blocker needs the engineer | A question item that names the team lead of the blocker |
| `/allow <code>` on Telegram for a grant item | The host starts the team lead once and closes the item. The page shows it under Closed items |
| A forwarded or bot `/allow`, or a wrong code | Nothing is pressed. The item stays open |

### 7.3 How the designs close the contract gaps

- `GET /api/state` carries the settings change log, as `settings.changes`.
- The page lists today and the six days before it. No route lists the days with a report.
- `POST /api/answer` takes an `itemNumber`.
- "lost link since" shows the time the process ended, else the time of the last stop.

---

## 8. Accessibility

### 8.1 Keyboard Navigation

Tab order follows the page: header, team leads, top pane, conversation, right column. Each control is a native button, link, field, or disclosure.
Enter and Space press a button. Enter sends an answer, and Shift and Enter add a line. Escape closes an answer box and the dialog.

### 8.2 Screen Reader Support

| Region or event | Announcement |
|---|---|
| Summary of the top pane | Live, polite: the count of items |
| A new N0 item | Alert |
| Day report unread sources | Alert |
| Team file fault | Alert |
| Job started, settings saved | Status |
| Item card | Label: "Item <n>, <kind>, <team lead>" |
| Grant names | A list, named "Names that Allow gives" |
| Dialog | Modal dialog, named by its title |
| Context bar | Hidden. The percentage text carries the value |

### 8.3 Colour Independence

Each closing reason, state, check result, and level is a word. Selection adds `aria-current` or `aria-pressed`.
The unknown state is also italic.

### 8.4 Focus Management

The dialog uses `showModal`, so focus stays inside. Focus starts on the title and returns to the team file button.
A state read never moves focus. After an item closes by the person's action, focus moves to the next card, or to the pane.

---

## 9. Responsive Considerations

### 9.1 Desktop (over 1200 px)

Columns of 250 px, 1fr, and 340 px, as today. Day report and Conversations use a left list and a main region.

### 9.2 Tablet (768 px to 1200 px)

Below 1100 px the columns are 190 px, 1fr, and 250 px, as today.

### 9.3 Narrow windows (under 768 px)

This plan adds no phone layout. The page keeps its columns, as today.
The new form, dialog, item card, and report each wrap inside 390 px of their own width.
The mockups show a one column layout. It is not part of this plan.

---

## 10. Animation Specifications

| Animation | Where | Duration | Easing |
|---|---|---|---|
| Dialog open and close | Team file dialog | `--motion-pane` | ease-out, ease-in |
| Skeleton pulse | Each loading region | `--motion-skeleton` | ease-in-out |

With reduced motion, each `--motion` token is 0 ms and the skeleton does not pulse. Each `--hold` token stays.

---

## 11. Layering, Hit Targets, and Scroll Ownership

### 11.1 Layering

| Layer | Token | Surfaces | Collision rule |
|---|---|---|---|
| Chrome | `--z-chrome` | Header, host banner | Never covers a pane |
| Panel | `--z-panel` | Columns and panes | Grid cells. They do not overlap |
| Overlay | `--z-overlay` | Team file dialog, page gate | The browser top layer for the dialog. The page gate closes the dialog first |

### 11.2 Hit Targets

No ancestor of these controls sets `pointer-events: none`, except a centre pane during a drag, as today.

| Control | Element that receives the event | Clickable bounds | Ancestor pointer-events |
|---|---|---|---|
| View tab | The button | The bordered box | None set |
| Item action | The button | The bordered box | None set |
| Closed items | The `summary` element | The full pane width | None set |
| Day button | The button | The whole box | None set |
| Record link | The `a` element | The link text | None set |
| Team lead row | The row button | The whole row | None set |
| Open the session | The button | The full column width | None set |
| Source switch and kind filter | The button | The bordered box | None set |
| Team file button | The button, which opens the file field | The full column width | None set |
| Close and Start this job | The button | The bordered box | None set |
| Model field | The `input` | The field and its `label` | None set |
| Add repo, Remove, Save settings | The button | The bordered box | None set |

### 11.3 Scroll Ownership

| Region | Owns the wheel and drag | Other surface |
|---|---|---|
| Page | No surface | The document does not scroll |
| Team lead column | The column | Nothing else moves |
| Top pane with items and closed items | The top pane | The closed list has no scroll of its own |
| Conversation list, day list | The list | The main region does not move |
| Day report body | The report body | The day list does not move |
| Session entries (slice 25) | The entry list | The source switch and filters stay |
| Thread entries | The entry list | The filters stay |
| Team file dialog | The dialog body, with `overscroll-behavior: contain` | The page behind does not scroll. The goal block has no scroll of its own |

---

## 12. Future Considerations

1. **More presses on Telegram:** slice 7 gives `/allow <code>` for a grant item only. A Deny, and a press on
   another kind, are later work.
2. **An End team lead control:** not in these epics, and the team lead list only grows.
3. **The send time on the Settings tab:** not in these epics.
4. **Save this job as a team file:** the design names it as later work.

---

## Document Validation Checklist

- [x] Every interactive component has a state table in Section 3.2.
- [x] Every component marks exactly one initial state.
- [x] Every timer names its arming event and its reset event.
- [x] Every control with a conditional existence appears in Section 3.3.
- [x] Every multi-valued setting appears in Section 2.3 with a default.
- [x] Every state change appears in Section 4.1 with a source and target state.
- [x] Every duration in Section 4.1 names a token from Section 4.2.
- [x] Every flow names its entry condition and its edge cases.
- [x] Every floating surface names a layer from Section 11.1.
- [x] Every control names its hit target element and its clickable bounds.
- [x] Every overlapping region names the surface that owns the gesture.
- [x] No section depends on the mockup for an answer.
