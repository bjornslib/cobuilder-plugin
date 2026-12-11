# priority.dev Web Page: Interaction Design Specification

**Version:** 1.0
**Date:** 2026-12-12
**Author:** Gate2bSpecs (agent), for the engineer to approve
**Product document:** `01-product.md`

The supplied design is `web-page-mockup.html`, revision 3, which the engineer
approved on 2026-12-12. It sets the layout and the content. This document
answers what the mockup cannot: what the page does over time. Where the mockup
was silent, this document makes a choice and marks it as a proposal. Section
1.2 lists every proposal in one table.

---

## 1. Overview

The page is the engineer's view of one orchestrator and its team leads. It
lives at a priority.dev URL. It has three columns. The left column lists the
team leads. The centre has two panes: "Since you last looked" on top and a chat
below. The right column lists what the selected team lead did on its own.

The engineer talks to one agent, the orchestrator (ADR-0054). The page never
sends text straight to a team lead. The chat field sends to the orchestrator
about the selected team lead. The orchestrator steers the team lead through the
steer gate. When the steer gate returns ASK or DENY, it opens an attention item,
and the page shows it in the top pane. The page also shows each held question of
a team lead there.

This document covers the page for epic E8, slice 16. It does not cover the
Telegram channel (slice 15). Both channels reach the same host, so an item that
one channel resolves closes on the other (Section 7.7).

The mockup has two parts that are not part of the page. The header pill "Gate 2b
design, revision 3" and the hard-coded label text of the bar are mockup
scaffolding. The page does not draw the pill. The bar label follows Section 6.3.

No colour literal appears in this document. No project token file exists yet for
the Durable host front end. Colours therefore map by role name (Section 6.9), and
slice 16 binds each role to a token when the front end starts.

### 1.1 Core Design Principles

1. **The summary always shows. The items show only when needed.** The top pane
   always starts with the summary. The items list exists only while something
   needs the engineer.
2. **One agent to talk to.** Every message the engineer writes goes to the
   orchestrator. The page offers no path to a team lead.
3. **Nothing moves under the pointer.** A new item, message, or event never
   shifts rows that the engineer reads. The page shows a count instead.
4. **The engineer owns the layout.** The engineer can fill the centre with one
   pane. The hidden pane stays one grab away and reports what it holds.
5. **A press that arrives too late fails safe.** A stale Reading on Allow gives
   DENY, and the item says so. A failed send keeps the engineer's text.
6. **No data labelling.** The page has no Right or Wrong mark, no Note, no Hide
   summary, and no score line.

### 1.2 Choices the mockup left open

The engineer approves or changes each row. Each row is a proposal.

| # | Choice | Why |
|---|--------|-----|
| P1 | The last-visit marker moves on leaving the view. It does not move after N seconds visible. | The summary stays stable while the engineer reads it. A marker that moves while visible would empty the summary under the engineer's eyes. |
| P2 | Leaving means: select another team lead, close the page, or hide the tab for 60 s. | A short tab switch must not reset the summary. A failed close signal only makes the next summary longer, never shorter. |
| P3 | The summary window is fixed while the view stays open. The pane shows its end time. | The prose cannot change while the engineer reads it. |
| P4 | The orchestrator writes the prose of the summary. The host counts the own actions and the steers from its event log. When the prose fails, the page shows the counts only. | The counts never depend on a model. The prose source belongs to the E8 build, and this document fixes only the states. |
| P5 | The first selected team lead is the one with the most items that need the engineer. Ties go to the newest activity. | The engineer's first job is to clear what waits. |
| P6 | The split is 42%. The page remembers a dragged value. It never remembers a full pane. | A hidden pane at load reads as a lost pane. |
| P7 | Items sort by level N0, N1, N2, then oldest first. A held question counts as N1. | The most urgent item comes first. A held question has no level in `AttentionItem`. |
| P8 | The key e on a question card edits the text that the card sends. The picks stay. | The mockup shows Edit. The Pi card ignores Edit, so the page defines it. |
| P9 | Allow, Deny, and Answer… show on an ASK item and on a DENY item. The host decides the result. | The mockup draws both verdicts alike. Whether a press may override a DENY rule belongs to E5 and E6. |
| P10 | A resolved item holds for 1.8 s, then leaves. A stale-Reading denial stays until the engineer presses Dismiss. | A routine result needs a short acknowledgement. A denial that the engineer did not expect needs a deliberate read. |
| P11 | The host reads as down after 15 s with no message. Reconnect tries wait 1, 2, 4, 8, 16, then 30 s. Send, Allow, Deny, and Answer… go inert while the host is down. | A send into a lost link fails after a long wait. An inert button tells the engineer sooner. |
| P12 | The chat field is a one-row text area. Enter sends and Shift+Enter adds a line. A failed message stays with Retry and Discard. A retry reuses the request id. | The reuse stops a second input in the host. |
| P13 | The chat sticks to the bottom within 24 px. A scrolled-up engineer sees a "N new" pill. | The engineer can read old messages while new ones arrive. |
| P14 | The right column keeps its place when an event arrives and shows a "N new" pill. Each list draws the newest 200 rows. | A long run stays fast. |
| P15 | The Full button of a full pane reads "Restore". | The mockup left the button unchanged and the bar alone restored the split. |
| P16 | The page ships the dark theme only. | The mockup is dark. The engineer approved no light theme. |
| P17 | Between 768 and 1099 px the columns shrink to 190, 1fr, and 250 px. Under 768 px the page shows tabs. | The three-column layout needs 900 px or more to stay readable. |
| P18 | Every timer value in Section 4.2 that carries the word "Proposal". | The mockup shows no time. |
| P19 | Times show as 24-hour HH:MM in the browser time zone. | The mockup shows HH:MM and names no zone. |

---

## 2. Information Architecture

### 2.1 Navigation Structure

```
priority.dev (one page)
├── Header: host status, team lead count, need-you count
├── Team leads (left)
│   └── one row for each team lead
├── Centre
│   ├── Since you last looked (top pane)
│   │   ├── Summary
│   │   └── Items that need you (held questions, steer-gate items)
│   ├── Grab bar
│   └── Conversation (bottom pane): the engineer talks to the orchestrator
└── Done on its own (right)
```

The page has one route. The URL hash `#tl=<team lead id>` names the selected
team lead. A reload and a shared link keep the selection. The hash changes when
the engineer selects a row.

### 2.2 Data Model

- **Team lead**: id, task title, status (needs you, working, done, lost link),
  time of last activity, count of open items.
- **Last visit**: one time for each team lead. The host stores it, so the page
  and a second browser agree.
- **Summary**: window start and end, count of the team lead's own actions, count
  of steers by the orchestrator, and prose.
- **Held question**: number, time, questions with options, picks, Other text,
  and the draft text. The draft follows `questionView` of the priority core.
- **Attention item**: the `AttentionItem` of E6 (`childId`, `level`, `verdict`,
  `ruleId`, `actionHash`, `readingHash`) plus the steer text, the reason, a
  number, and a time.
- **Chat message**: kind (team lead, orchestrator to team lead, orchestrator to
  engineer, engineer), sender text, time, text, and for the engineer's own
  messages a request id.
- **Activity event**: time, kind (shell, read, file edit, test run, or steer
  allowed by a rule), text, and for a steer the rule id.

An own action counts every activity event that is not a steer. A steer count
counts every steer that the orchestrator sent in the window, whatever the path.

### 2.3 Declared Defaults

| Setting | Default value | Alternatives | Note | Declared where |
|---|---|---|---|---|
| theme | dark | Light, follow system | Only the dark theme has a design. A light theme is out of scope (Section 12). | Token file of the page |
| selectedTeamLead | the team lead with the most items that need the engineer | Any team lead | Ties go to the newest activity. With no item anywhere, the newest activity wins. A team lead id in the URL hash overrides the rule. | Page store |
| centreMode | split | Digest full, chat full | The page always loads in split. It never restores a full pane, because a hidden pane at load reads as a lost pane. | Page store |
| splitTopPct | 42 | 15 to 85 | The top pane takes 42% of the centre. The page remembers the last dragged value in the browser. A reload keeps it. A first visit uses 42. | Page store, browser storage |
| splitBoundsPct | [15, 85] | None | Drag and arrow keys clamp to these values. | GrabBar |
| grabBarHeightPx | {"split": 14, "full": 22} | None | The bar is 14 px in split and 22 px when a pane fills the centre. | GrabBar |
| dragThresholdPx | 4 | None | Less travel than this counts as a click. | GrabBar |
| leaveRule | on leaving the view | After N seconds visible | The last-visit marker moves when the engineer leaves the team lead's view. It never moves while the engineer reads. | Page store, host document |
| summaryWindow | last visit to the moment the view opened | None | The window stays fixed while the view stays open. A first visit starts at the team lead's start. | SummaryBlock |
| itemOrder | level N0 first, then N1, then N2, then oldest first | Newest first | A held question counts as N1 for this order. | DigestPane |
| answerBox | absent | Open | The Answer box does not exist until the engineer presses Answer…. | SteerGateItem |
| draftBox | collapsed to two lines | Expanded | The "What will be sent" box shows two lines. The arrow shows all lines. | QuestionCard |
| chatStick | stuck to the bottom | Free | The list stays at the bottom until the engineer scrolls up more than 24 px. | ChatList |
| chatStickThresholdPx | 24 | None | Distance from the bottom that still counts as stuck. | ChatList |
| activityOrder | newest first | Oldest first | The right column lists the newest event at the top. | ActivityPane |
| rowCap | 200 | None | The chat and the right column draw the newest 200 rows. A "Show older" button loads more. | ChatList, ActivityPane |
| timeFormat | 24-hour HH:MM in the browser time zone, with a date before an older day | 12-hour, UTC | Today shows HH:MM. An earlier day shows "Dec 11 09:47". | Page store |
| teamLeadOrder | needs you, then working, then lost link, then done, then newest first | Name order | The list order follows the work that waits. | TeamLeadList |
| narrowBreakpointPx | 768 | None | Under this width the page shows one column with tabs. | Layout |
| narrowStartTab | since | team-leads, conversation, done | The narrow layout opens on "Since you last looked". | MobileTab |
| chatEnter | Enter sends, Shift+Enter adds a line | Enter adds a line | The field is one row at rest. | ChatInput |
| reducedMotion | follow the system setting | Always animate | Under reduced motion every --motion token reads 0 ms. | Token file of the page |

---

## 3. States

### 3.1 Screen States

| State | Trigger | What the person sees |
|-------|---------|----------------------|
| Connecting (initial) | The page loads | The header shows "connecting". The three columns show skeletons. No item control exists. |
| Populated | The first snapshot arrives | The selected team lead fills the centre and the right column. |
| No team lead | The host reports none | The left column says "No team leads yet. Give the orchestrator a goal." The centre and right column are absent. The header counts show 0. |
| Nothing needs you | A team lead has no open item | The summary says nothing needs the engineer. The items list is absent. |
| Host down | `--hold-heartbeat` ends with no message | The banner appears. The pill reads "host down". Action buttons go inert. |
| Reconnecting | A reconnect try runs | The banner reads "Reconnecting. Next try in <n> s". |
| Token refused | The host refuses the page token | The page shows one message: "The host refused this page. Open the link again." No other control exists. |
| Narrow | The viewport is under 768 px | One column with four tabs. |

### 3.2 Component States

Each table covers the ten states of the vocabulary. A state that does not apply
says why. The exact classes sit in `ui-spec.jsonc`.

#### HostStatusPill

Header pill that shows the link to the host.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Green dot and the text "host on". Green border and text (`status-ok`). | No | Not applicable |
| Hover | Not applicable. The element is not interactive. | No | Not applicable |
| Focus-visible | Not applicable. The element is not interactive. | No | Not applicable |
| Pressed | Not applicable. The element is not interactive. | No | Not applicable |
| Selected | Not applicable. The element is not interactive. | No | Not applicable |
| Disabled | Not applicable. The element is not interactive. | No | Not applicable |
| Loading | Muted dot and the text "connecting". | Yes | Starts: page load, or each reconnect try. Resets: first message from the host. |
| Error | Red dot and the text "host down" with "last seen 09:47". Red border and text (`status-error`). | No | Starts: each message from the host arms the --hold-heartbeat countdown. No arming on mount.. Resets: the next message from the host. |
| Empty | Not applicable. The element is not interactive. | No | Not applicable |
| Transient | Not applicable. The element is not interactive. | No | Not applicable |

#### HostBanner

Strip under the header that explains a lost host link and the reconnect.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Not rendered. Section 3.3 gates it. | Yes | Not applicable |
| Hover | Not applicable. The element is not interactive. | No | Not applicable |
| Focus-visible | Not applicable. The element is not interactive. | No | Not applicable |
| Pressed | Not applicable. The element is not interactive. | No | Not applicable |
| Selected | Not applicable. The element is not interactive. | No | Not applicable |
| Disabled | Not applicable. The element is not interactive. | No | Not applicable |
| Loading | Text "Reconnecting. Next try in <n> s" on the warn surface. | No | Starts: each failed reconnect try, with the next back-off step. Resets: a try succeeds. |
| Error | Text "The host does not answer. This page shows the state of 09:47. The items below may be out of date." on the error surface. | No | Not applicable |
| Empty | Not applicable. The element is not interactive. | No | Not applicable |
| Transient | Text "Back online" on the ok surface. | No | Starts: the first message after a lost link. Resets: after --hold-ack the banner leaves. |

#### TeamLeadRow

One team lead in the left column.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Border `border`. Name left, badge right, task and last time below. | Yes | Not applicable |
| Hover | Border lifts to `accent` at half strength. Cursor pointer. | No | Not applicable |
| Focus-visible | 2 px ring in `ring`, 2 px offset. | No | Not applicable |
| Pressed | Surface darkens one step while the pointer is down. | No | Not applicable |
| Selected | Border `accent` and surface `surface-selected`. The row carries aria-current. | No | Not applicable |
| Disabled | Not applicable. A team lead can always be viewed. The row is never inert. | No | Not applicable |
| Loading | Selected look. The badge shows a 12 px spinner in place of its text. | No | Starts: the engineer selects the row. Resets: the snapshot of this team lead arrives. |
| Error | Badge reads "lost link" in `status-error`. The coding machine does not answer. | No | Not applicable |
| Empty | Not applicable. A row exists only for a team lead. | No | Not applicable |
| Transient | The row surface flashes `surface-selected` for --hold-status when its badge count rises and the row is not selected. | No | Starts: the badge count rises. Resets: a second rise restarts the hold. |

#### DigestPane

The top centre pane, "Since you last looked". Holds the summary and the items that need the engineer.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Header, then the summary, then every item that needs the engineer. | No | Not applicable |
| Hover | Not applicable. The pane has no hover state. | No | Not applicable |
| Focus-visible | 2 px ring in `ring` inside the pane edge. The pane is a keyboard scroll region. | No | Not applicable |
| Pressed | Not applicable. The pane is a region and not a control. | No | Not applicable |
| Selected | Not applicable. The pane is a region and not a control. | No | Not applicable |
| Disabled | Not applicable. The pane never turns inert. Its buttons do when the host is down. | No | Not applicable |
| Loading | Header text shows. The summary and the items show a skeleton. | Yes | Starts: the engineer selects a team lead, or the page loads. Resets: the snapshot arrives or fails. |
| Error | One line: "This team lead did not load." and a Retry button. | No | Not applicable |
| Empty | The summary only. It says nothing happened and nothing needs the engineer. No items list. | No | Not applicable |
| Transient | Not applicable. Section 4.1 holds the changes of the pane. | No | Not applicable |

#### SummaryBlock

The always-present summary at the top of the digest pane.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Accent rule at the left. Line 1: time span, own-action count, steer count. Then the prose. | No | Not applicable |
| Hover | Not applicable. The element is not interactive. The block holds text only. | No | Not applicable |
| Focus-visible | Not applicable. The element is not interactive. The block holds text only. | No | Not applicable |
| Pressed | Not applicable. The element is not interactive. The block holds text only. | No | Not applicable |
| Selected | Not applicable. The element is not interactive. The block holds text only. | No | Not applicable |
| Disabled | Not applicable. The element is not interactive. The block holds text only. | No | Not applicable |
| Loading | Skeleton lines for the span and the prose. | Yes | Starts: the engineer selects a team lead, or the page loads. Resets: the counts arrive. |
| Error | The span and the counts show. The prose line reads "No written summary. The orchestrator did not answer." | No | Not applicable |
| Empty | The span and the line "Nothing happened since 09:12." | No | Not applicable |
| Transient | Not applicable. The element is not interactive. The block holds text only. | No | Not applicable |

#### QuestionCard

One held question of a team lead, with its options and its draft.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Warn border. Kind line "QUESTION HELD · #3" and the time. Question text, options with [ ] markers, an Other row, the draft box, then Send, Edit, and Decline to answer. Nothing is picked and Send is inert. | Yes | Not applicable |
| Hover | Border lifts one step. Cursor default. | No | Not applicable |
| Focus-visible | 2 px ring around the card when focus is inside. The current option carries the "›" marker. | No | Not applicable |
| Pressed | The option row under the pointer darkens while the pointer is down. | No | Not applicable |
| Selected | At least one option or Other text is set. Markers read [•] or [x]. The draft box names each answer. Send turns active when every question has an answer. | No | Not applicable |
| Disabled | The host is down. Every button and option is inert and at 50% opacity. | No | Not applicable |
| Loading | Send shows a spinner and reads "Sending…". All controls lock. | No | Starts: the engineer presses Send or s. Resets: the host replies, or --hold-send-timeout ends. |
| Error | A red line under the actions: "Not sent. Try again." The picks stay and Send is active. | No | Not applicable |
| Empty | Not applicable. A held question always has at least one question. | No | Not applicable |
| Transient | Border turns `status-ok`. Text "Sent · 09:51" replaces the actions. The same look shows "Answered on Telegram · 09:51" when another channel answers first. | No | Starts: the host confirms the answer, or reports it closed elsewhere. Resets: after --hold-ack the card leaves. |

#### SteerGateItem

One ASK or DENY attention item of the steer gate.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Warn border for ASK, error border for DENY. Kind line "ASK · steer gate · #4", a level chip (N0, N1, or N2), and the time. The steer text, the reason, then Allow, Deny, and Answer…. | Yes | Not applicable |
| Hover | Border lifts one step. | No | Not applicable |
| Focus-visible | 2 px ring around the item when focus is inside. | No | Not applicable |
| Pressed | Not applicable. The item is not pressable. Its buttons carry the pressed state. | No | Not applicable |
| Selected | The Answer box is open. Border turns `accent`. | No | Not applicable |
| Disabled | The host is down. Allow, Deny, and Answer… are inert at 50% opacity. | No | Not applicable |
| Loading | The pressed button shows a spinner and reads "Allowing…", "Denying…", or "Sending…". The other buttons lock. | No | Starts: the engineer presses Allow, Deny, or the Answer box Send. Resets: the host replies, or --hold-send-timeout ends. |
| Error | Two forms. A failed request shows "Not sent. Try again." and keeps the buttons active. A stale Reading shows "Denied. The team lead moved on, so this Reading is no longer the newest." and a Dismiss button, and the buttons leave. | No | Not applicable |
| Empty | Not applicable. An item always names a steer. | No | Not applicable |
| Transient | Border turns `status-ok` for Allowed and `status-error` for Denied. Text "Allowed · 09:50", "Denied · 09:50", "Already sent", or "Answered on Telegram" replaces the actions. | No | Starts: the host reports the result. Resets: after --hold-ack the item leaves. |

#### AnswerBox

The text box that Answer… opens inside a steer-gate item.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Open, with text. Send is active. | No | Not applicable |
| Hover | Border lifts to `accent` at half strength. | No | Not applicable |
| Focus-visible | 2 px ring in `ring` around the field. | No | Not applicable |
| Pressed | Not applicable. The field is a text entry. Send carries the pressed state in the item. | No | Not applicable |
| Selected | Not applicable. The box has no current choice. | No | Not applicable |
| Disabled | Field and Send are inert while a send runs or the host is down. The text stays. | No | Not applicable |
| Loading | Send shows a spinner. | No | Starts: the engineer presses Send. Resets: the host replies, or --hold-send-timeout ends. |
| Error | A red line: "Not sent. Try again." The text stays. | No | Not applicable |
| Empty | Open, no text, one row, placeholder "Answer the orchestrator". Send is inert. The field takes focus on open. | Yes | Not applicable |
| Transient | Not applicable. The box has no temporary change. | No | Not applicable |

#### ChatList

The scrolling list of chat messages of the selected team lead.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Messages in time order, oldest at the top. The view sits at the bottom. | No | Not applicable |
| Hover | Not applicable. The list has no hover state. | No | Not applicable |
| Focus-visible | 2 px ring in `ring` inside the list edge. The list is a keyboard scroll region. | No | Not applicable |
| Pressed | Not applicable. The list is a region and not a control. | No | Not applicable |
| Selected | Not applicable. The list is a region and not a control. | No | Not applicable |
| Disabled | Not applicable. The list never turns inert. | No | Not applicable |
| Loading | Three skeleton bubbles. | Yes | Starts: the engineer selects a team lead, or the page loads. Resets: the history arrives or fails. |
| Error | One line: "The conversation did not load." and a Retry button. | No | Not applicable |
| Empty | One muted line: "No messages yet. Write to the orchestrator below." | No | Not applicable |
| Transient | Not applicable. Section 4.1 holds the changes of the list. | No | Not applicable |

#### ChatMessage

One bubble of the chat.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Team lead and orchestrator bubbles sit left. Engineer bubbles sit right. The first line names the sender and the time. | Yes | Not applicable |
| Hover | Not applicable. The bubble is text and is not interactive in this state. | No | Not applicable |
| Focus-visible | Not applicable. The bubble is text and is not interactive in this state. | No | Not applicable |
| Pressed | Not applicable. The bubble is text and is not interactive in this state. | No | Not applicable |
| Selected | Not applicable. The bubble is text and is not interactive in this state. | No | Not applicable |
| Disabled | Not applicable. A bubble never turns inert. | No | Not applicable |
| Loading | Not applicable. The sending look is the transient state. | No | Not applicable |
| Error | An engineer bubble only. A red line "Not sent" with Retry and Discard buttons. | No | Not applicable |
| Empty | Not applicable. The bubble is text and is not interactive in this state. | No | Not applicable |
| Transient | An engineer bubble only. The bubble shows at 60% opacity with the line "sending…". | No | Starts: the engineer presses Send. Resets: the host confirms, or --hold-send-timeout ends and the bubble goes to the error state. |

#### ChatInput

The field and Send button that write to the orchestrator about the selected team lead.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | One row. Placeholder "Message the orchestrator about tl-checkout". Send is inert. | Yes | Not applicable |
| Hover | Field border lifts to `accent` at half strength. | No | Not applicable |
| Focus-visible | 2 px ring in `ring` around the field. | No | Not applicable |
| Pressed | Send darkens while the pointer is down. | No | Not applicable |
| Selected | The field holds text. Send is active. The field grows to at most four rows. | No | Not applicable |
| Disabled | The host is down. The field still takes text. Send is inert with the title "The host is down". | No | Not applicable |
| Loading | Not applicable. Sends do not lock the field. Each send has its own request id. | No | Not applicable |
| Error | Not applicable. A failed send shows on its own bubble. | No | Not applicable |
| Empty | Not applicable. The default state is the empty state. | No | Not applicable |
| Transient | Not applicable. The field has no temporary change. | No | Not applicable |

#### ActivityPane

The right column, "Done on its own", newest event first.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Events in a vertical line, newest at the top. Each has a dot, a time and kind line, and a text line. Steers that a rule allowed carry a green dot. | No | Not applicable |
| Hover | Not applicable. The column has no hover state. | No | Not applicable |
| Focus-visible | 2 px ring in `ring` inside the column edge. | No | Not applicable |
| Pressed | Not applicable. The column is a region and not a control. | No | Not applicable |
| Selected | Not applicable. The column is a region and not a control. | No | Not applicable |
| Disabled | Not applicable. The column never turns inert. | No | Not applicable |
| Loading | Four skeleton rows. | Yes | Starts: the engineer selects a team lead, or the page loads. Resets: the events arrive or fail. |
| Error | One line: "This list did not load." and a Retry button. | No | Not applicable |
| Empty | One muted line: "Nothing done on its own yet." | No | Not applicable |
| Transient | Not applicable. Section 4.1 holds the changes of the column. | No | Not applicable |

#### NewPill

The "N new" pill that shows when new rows arrive out of view. One in the chat, one in the right column.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Accent border. Text "↓ 2 new" in the chat and "↑ 2 new" in the right column. | Yes | Not applicable |
| Hover | Border brightens to `accent`. | No | Not applicable |
| Focus-visible | 2 px ring in `ring`, 2 px offset. | No | Not applicable |
| Pressed | Surface darkens while the pointer is down. | No | Not applicable |
| Selected | Not applicable. The pill has no current choice. | No | Not applicable |
| Disabled | Not applicable. The pill renders only while it has a count. | No | Not applicable |
| Loading | Not applicable. The pill renders only while it has a count. | No | Not applicable |
| Error | Not applicable. The pill renders only while it has a count. | No | Not applicable |
| Empty | Not applicable. The pill renders only while it has a count. | No | Not applicable |
| Transient | The count changes and the pill holds its look for --hold-status. | No | Starts: the count changes. Resets: a second change restarts the hold. |

#### FullButton

The Full button in the header of each centre pane.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Text "⤢ Full". Border `border`. | Yes | Not applicable |
| Hover | Border lifts to `accent`. | No | Not applicable |
| Focus-visible | 2 px ring in `ring`, 2 px offset. | No | Not applicable |
| Pressed | Surface darkens while the pointer is down. | No | Not applicable |
| Selected | The pane fills the centre. The text reads "⤡ Restore" and aria-pressed is true. | No | Not applicable |
| Disabled | Not applicable. The button is gated and never inert. | No | Not applicable |
| Loading | Not applicable. The button has no wait or fault. | No | Not applicable |
| Error | Not applicable. The button has no wait or fault. | No | Not applicable |
| Empty | Not applicable. The button has no wait or fault. | No | Not applicable |
| Transient | Not applicable. The button has no wait or fault. | No | Not applicable |

#### GrabBar

The bar between the two centre panes. It resizes the split and brings a hidden pane back.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | 14 px tall. A 36 by 3 px handle in the middle. No label. The hit area reaches 5 px above and below. | Yes | Not applicable |
| Hover | Surface lifts to `surface-bar-active`. Cursor row-resize. | No | Not applicable |
| Focus-visible | 2 px ring in `ring` inside the bar. | No | Not applicable |
| Pressed | The handle turns `accent` while the pointer is down. After 4 px of travel the bar counts as a drag, and both panes lose pointer events until release. | No | Not applicable |
| Selected | A pane fills the centre. The bar is 22 px tall and shows the label of the hidden pane. Surface `surface-bar-active`, text `foreground`, cursor pointer. | No | Not applicable |
| Disabled | Not applicable. The bar is gated below 768 px and never inert. | No | Not applicable |
| Loading | Not applicable. The bar waits for nothing. | No | Not applicable |
| Error | Not applicable. The bar has no fault. | No | Not applicable |
| Empty | Not applicable. The bar always has a handle. | No | Not applicable |
| Transient | The label of a full bar turns `status-warn` when the hidden pane gets a new message or a new item. | No | Starts: a new message or item reaches the hidden pane. Resets: the pane returns. |

#### MobileTab

One tab of the single-column layout under 768 px.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| Default | Muted text, no underline. The "Since you last looked" tab shows the need-you count in a warn badge. | Yes | Not applicable |
| Hover | Text brightens to `foreground`. | No | Not applicable |
| Focus-visible | 2 px ring in `ring` inside the tab. | No | Not applicable |
| Pressed | Surface darkens while the pointer is down. | No | Not applicable |
| Selected | Accent underline and `foreground` text. aria-selected is true. | No | Not applicable |
| Disabled | Not applicable. A tab is never inert. | No | Not applicable |
| Loading | Not applicable. A tab waits for nothing. | No | Not applicable |
| Error | Not applicable. A tab has no fault. | No | Not applicable |
| Empty | Not applicable. A tab always has a label. | No | Not applicable |
| Transient | The count badge holds a flash for --hold-status when the count changes. | No | Starts: the count changes. Resets: a second change restarts the hold. |

The summary, the items, the chat, and the activity rows also have colour-blind
rules. Section 8.3 holds them.

### 3.3 Visibility Gating

A gated control is absent. A disabled control is visible and inert. The page
gates the controls below. It disables Send, Allow, Deny, and Answer… while the
host is down, because the card stays visible and the engineer must see what
waits.

| Control | Renders when | Removed when | Note |
|---|---|---|---|
| Items list | At least one held question or attention item is open for the selected team lead | None is open. The summary then says that nothing needs the engineer | Absent, not drawn empty. |
| QuestionCard | A held question is open for the selected team lead | The host reports the answer or the close | The card leaves after --hold-ack. |
| SteerGateItem | An ASK or DENY attention item is open for the selected team lead | The host reports the result and --hold-ack ends | Same dwell as the card. |
| Level chip | The item is an attention item | The item leaves | A held question has no chip. |
| Answer box | The engineer pressed Answer… on that item | Esc, a send that the host confirms, or the item leaves | Absent until pressed. |
| Dismiss button | The item shows the stale-Reading denial | The engineer presses it | The only way that item leaves. |
| Edit field of the draft | The engineer pressed e or Edit on the card | Esc, or the card leaves | The draft box shows text until then. |
| Other field | The engineer pressed o on a question | Enter or Esc | The row shows "Other: o to type" until then. |
| Retry button in a pane | That pane failed to load | A load starts | One button for each failed pane. |
| Retry and Discard on a bubble | An engineer message failed to send | A retry starts, or Discard is pressed | Only on an engineer bubble. |
| NewPill in the chat | The list is scrolled up and unseen messages exist | The list reaches the bottom | Shows the count of unseen messages. |
| NewPill in the right column | The column is scrolled down and unseen events exist | The column reaches the top | Shows the count of unseen events. |
| Show older button | More rows exist than the 200 drawn | All older rows are loaded | One for the chat and one for the right column. |
| HostBanner | The host reads as down, or the link just came back | --hold-ack after the link comes back | Absent while the host is on. |
| Need-you count in the header | At least one item is open on any team lead | None is open | The pill is absent at zero. |
| Full button | The viewport is at least 768 px wide | The viewport is under 768 px | Absent in the narrow layout. |
| GrabBar | The viewport is at least 768 px wide | The viewport is under 768 px | Absent in the narrow layout. |
| Grab bar label | A centre pane fills the centre | The split returns | The label names the hidden pane. |
| Mobile tab bar | The viewport is under 768 px | The viewport is at least 768 px | Replaces the three columns. |

Send on a question card is disabled, not gated, until every question has an
answer. The card still shows the draft.

---

## 4. Transitions

### 4.1 Transition Table

| Trigger | From | To | Duration | Easing | Guard or reset |
|---|---|---|---|---|---|
| The page loads, or the engineer selects a team lead | Loading | Populated | `--motion-fade` | ease-out | The snapshot arrives. A new selection restarts the load and drops the old one. |
| The engineer clicks a team lead row | TeamLeadRow default | TeamLeadRow loading, then selected | `--motion-press` | ease-out | The old row returns to default. The old team lead's last-visit marker moves (Section 5.2). |
| The engineer presses Full on the digest pane | Split | Digest full | `--motion-pane` | ease-out | The chat pane collapses to 0. The bar grows to 22 px and shows its label. |
| The engineer presses Full on the chat pane | Split | Chat full | `--motion-pane` | ease-out | The digest pane collapses to 0. The bar grows to 22 px and shows its label. |
| The engineer clicks the bar with under 4 px of travel | Digest full, or chat full | Split | `--motion-pane` | ease-out | The split returns to the last top value. The label leaves. |
| The engineer drags the bar more than 4 px | Split | Split with a new top value | `--motion-instant` | linear | The value clamps to 15%-85%. The pointer release stores the value. |
| The engineer drags the bar more than 4 px | Digest full, or chat full | Split with a new top value | `--motion-instant` | linear | The first move leaves the full state. The same clamp applies. |
| The engineer presses an arrow key on the focused bar | Split | Split with a new top value | `--motion-pane` | ease-out | Up and Down move 5%. Home and End go to 15% and 85%. Enter on a full bar restores the split. |
| The host opens an item for the selected team lead | No item, or the items list | Items list with the new item | `--motion-item-in` | ease-out | Scroll anchoring keeps the rows the engineer reads in place. |
| The engineer picks an option or types Other text | QuestionCard default | QuestionCard selected | `--motion-press` | ease-out | Clearing every pick returns the card to default. |
| The engineer presses s or Send | QuestionCard selected | QuestionCard loading | `--motion-press` | ease-out | Guard: every question has an answer. --hold-send-timeout arms on the press and resets when the host replies. |
| The host confirms the answer | QuestionCard loading | QuestionCard transient | `--motion-fade` | ease-out | The card holds --hold-ack. |
| The host does not confirm, or refuses | QuestionCard loading | QuestionCard error | `--motion-fade` | ease-out | The picks stay. A new press of Send or s retries with the same request id. |
| --hold-ack ends | QuestionCard transient | Card removed | `--motion-item-out` | ease-in | The next item takes focus (Section 8.4). |
| The engineer presses d or Decline to answer | QuestionCard default or selected | QuestionCard loading | `--motion-press` | ease-out | Decline needs no answer. The same timeout and result rows apply. |
| The engineer presses Answer… | SteerGateItem default | SteerGateItem selected | `--motion-item-in` | ease-out | The Answer box renders and takes focus. |
| The engineer presses Esc in the Answer box | SteerGateItem selected | SteerGateItem default | `--motion-item-out` | ease-in | The text stays for the next open on this item. |
| The engineer presses Allow, Deny, or the Answer box Send | SteerGateItem default or selected | SteerGateItem loading | `--motion-press` | ease-out | --hold-send-timeout arms on the press and resets when the host replies. |
| The host reports sent, denied, or duplicate | SteerGateItem loading | SteerGateItem transient | `--motion-fade` | ease-out | The item holds --hold-ack. A duplicate reads "Already sent". |
| The host reports a stale Reading after Allow | SteerGateItem loading | SteerGateItem error (stale) | `--motion-fade` | ease-out | The verdict is DENY. The item stays until the engineer presses Dismiss. |
| The host reports a block, or the request fails | SteerGateItem loading | SteerGateItem error (not sent) | `--motion-fade` | ease-out | A block names the rule and ends the item as DENY. A failure keeps the buttons. |
| The engineer presses Dismiss | SteerGateItem error (stale) | Item removed | `--motion-item-out` | ease-in | Focus moves as in Section 8.4. |
| Another channel resolves the item or the question | Any open state | Transient (closed elsewhere) | `--motion-fade` | ease-out | The text names the channel. --hold-ack, then the item leaves. |
| The engineer presses Send or Enter in the chat field | ChatInput selected | ChatMessage transient | `--motion-press` | ease-out | The field clears. The list scrolls to the bottom. --hold-send-timeout arms on the press. |
| The host confirms the message | ChatMessage transient | ChatMessage default | `--motion-fade` | ease-out | --hold-send-timeout resets. |
| --hold-send-timeout ends, or the host refuses | ChatMessage transient | ChatMessage error | `--motion-fade` | ease-out | The text stays on the bubble. |
| The engineer presses Retry on a bubble | ChatMessage error | ChatMessage transient | `--motion-press` | ease-out | The send reuses the request id, so the host never makes a second input. |
| A message arrives and the list is scrolled up | ChatList default, stuck false | NewPill rendered | `--motion-fade` | ease-out | The count rises with each message. |
| The engineer presses the pill, or scrolls to the bottom | NewPill rendered | NewPill removed, list stuck | `--motion-pane` | ease-out | The pill leaves when the list reaches the bottom. |
| A new message or item reaches the hidden pane | GrabBar selected | GrabBar transient | `--motion-fade` | ease-out | The label count rises and the label turns warn. The pane stays hidden. |
| An event arrives and the right column is scrolled down | ActivityPane default | NewPill rendered (up) | `--motion-fade` | ease-out | The column does not jump. |
| --hold-heartbeat ends with no message from the host | HostStatusPill default | HostStatusPill error, HostBanner error | `--motion-fade` | ease-out | --hold-heartbeat arms on each message and resets on the next message. |
| A reconnect try fails | HostBanner error or loading | HostBanner loading | `--motion-fade` | ease-out | The next wait doubles up to --hold-retry-max. |
| A message arrives after a lost link | HostStatusPill error | HostStatusPill default, HostBanner transient | `--motion-fade` | ease-out | The banner holds --hold-ack. The page reloads the snapshot of the selected team lead. |
| The tab stays hidden for --hold-leave | Viewing | Left | `--hold-leave` | linear | The wait arms when the tab hides and resets when it shows again. The marker moves at the end. |
| The tab shows again after the engineer left | Left | Viewing with a new summary window | `--motion-fade` | ease-out | The summary window restarts at the moved marker. |
| The engineer presses a mobile tab | MobileTab default | MobileTab selected | `--motion-tab` | ease-out | The other tab returns to default. |
| The viewport crosses 768 px | Three-column layout | Tab layout (or back) | `--motion-instant` | linear | The selected team lead and the data stay. The split value stays in the store. |

### 4.2 Timing Tokens

Every value that says "Proposal" is P18. The tokens read 0 ms under a
reduced-motion setting, except the `--hold-` tokens, which are waits and not
motion.

| Token | Value | Used for |
|---|---|---|
| `--motion-instant` | 0 ms | A change that follows the pointer or swaps the layout. No easing. |
| `--motion-press` | 90 ms | Press down and press release of a button, a row, or a tab. |
| `--motion-fade` | 200 ms | Host pill, banner, state-change fades, and the sending look. |
| `--motion-pane` | 180 ms | Pane fill, pane restore, and the scroll to the bottom of the chat. |
| `--motion-item-in` | 180 ms | An item or an Answer box appears. |
| `--motion-item-out` | 150 ms | An item or an Answer box leaves. |
| `--motion-tab` | 120 ms | The mobile tab change. |
| `--motion-skeleton` | 1500 ms | The loading pulse. |
| `--hold-status` | 600 ms | Minimum dwell for a changed badge, count, or pill. |
| `--hold-ack` | 1800 ms | Dwell of a resolved item and of the Back online banner. |
| `--hold-send-timeout` | 10000 ms | The wait for the host to confirm a send. Proposal. |
| `--hold-heartbeat` | 15000 ms | The wait for any message from the host before the host reads as down. Proposal. |
| `--hold-leave` | 60000 ms | How long the tab stays hidden before the engineer counts as having left. Proposal. |
| `--hold-retry-max` | 30000 ms | The largest wait between reconnect tries. The waits go 1, 2, 4, 8, 16, then this value. Proposal. |

---

## 5. Interaction Flows

### 5.1 Opening the page

**User goal:** See what waits and what happened.

**Entry condition:** The engineer opens the priority.dev URL with a valid token.

**Flow:**

1. The page renders in the Connecting state. The header pill reads "connecting".
2. The first snapshot arrives. The page counts the items that need the engineer
   for each team lead.
3. The page selects a team lead. A hash in the URL wins. Otherwise the team lead
   with the most open items wins (P5).
4. The centre opens in split at 42%, or at the remembered value (P6).
5. The summary window runs from the last-visit marker of that team lead to now.
6. The "Since you last looked" pane shows the summary, then the items.

**Edge cases:**

- If the hash names an unknown team lead, the page ignores it and applies the
  default rule.
- If no team lead needs the engineer, the newest activity wins.
- If the team lead list is empty, the page shows the No team lead state.
- If the engineer never visited this team lead, the window starts at the start
  of the team lead and the span line says "First look".

### 5.2 Reading what happened, and leaving

**User goal:** Catch up on one team lead without losing the thread.

**Entry condition:** A team lead is selected.

**Flow:**

1. The summary shows the window, for example "09:12 → 09:47 · 6 actions on its
   own · 1 steer by the orchestrator", and the prose.
2. The window end stays at 09:47 while the view stays open (P3). New events show
   in the right column and in the chat.
3. The engineer leaves the view. Leaving means one of three events (P2): the
   engineer selects another team lead, the page closes, or the tab stays hidden
   for `--hold-leave`.
4. The page writes the last-visit marker of the team lead as the moment of
   leaving (P1). The page sends it through the gateway, and the host stores it.
5. The next open of this team lead starts the window at that moment.

**Edge cases:**

- If the page close signal fails, the marker stays old. The next summary is
  longer, never shorter.
- If the engineer returns to the tab before `--hold-leave` ends, nothing moves.
- If the engineer selects the same row again, nothing moves.
- If a team lead had no event in the window, the summary says nothing happened
  and the prose line is absent.

### 5.3 Answering a held question

**User goal:** Answer a question that a team lead holds.

**Entry condition:** A question card is open for the selected team lead.

**Flow:**

1. The card shows the question, its options, and the draft "Provide your
   response". Send is inert.
2. The engineer picks an option. A click, the keys Space and Enter, or a digit
   key picks. The draft then names each answer.
3. For a free answer, the engineer presses o. The Other field opens and takes
   focus. Enter keeps the text. Esc cancels.
4. When every question has an answer, Send turns active.
5. The engineer presses s or Send. The card shows "Sending…".
6. The host confirms. The card turns green, reads "Sent · 09:51", and leaves
   after `--hold-ack`.

**Edge cases:**

- The key d, or Decline to answer, sends a decline. It needs no answer.
- The key e opens the draft for editing (P8). The picks stay. Esc restores the
  generated draft.
- If the send fails, the card shows "Not sent. Try again." The picks stay.
- If another channel answers first, the card reads "Answered on Telegram" and
  leaves (Section 7.7).
- A multi-choice question toggles a pick. A single-choice question keeps one.

### 5.4 Deciding a steer-gate item

**User goal:** Decide a steer that the orchestrator wants to send.

**Entry condition:** An attention item with verdict ASK or DENY is open.

**Flow:**

1. The item shows the steer text, the reason, and the level chip.
2. The engineer presses Allow. The item shows "Allowing…".
3. The host rechecks that the Reading in the item is still the newest. It then
   sends the steer once and reports "sent".
4. The item turns green, reads "Allowed · 09:50", and leaves after `--hold-ack`.
5. The orchestrator then writes to the engineer or to the team lead. The chat
   shows it.

**Edge cases:**

- Deny records the denial. The item reads "Denied · 09:50".
- Answer… opens the Answer box. The engineer types a reply. Send passes it to the
  orchestrator as the engineer's answer. The orchestrator then decides what to
  steer.
- If the Reading is stale, the host gives DENY. The item reads "Denied. The team
  lead moved on, so this Reading is no longer the newest." The item stays until
  the engineer presses Dismiss (P10). The orchestrator reads the new stop and may
  open a new item.
- If the host reports "duplicate", the item reads "Already sent".
- If the host reports "blocked", the item names the rule and ends as DENY.
- A DENY item shows the same three buttons (P9). The host decides the result.

### 5.5 Talking to the orchestrator

**User goal:** Tell the orchestrator something about the selected team lead.

**Entry condition:** A team lead is selected.

**Flow:**

1. The engineer types in the field. The Send button turns active.
2. The engineer presses Enter or Send. The field clears.
3. The message appears as an engineer bubble at 60% opacity with "sending…". The
   list scrolls to the bottom.
4. The host confirms. The bubble turns solid.
5. The orchestrator answers. Its bubble reads "orchestrator → you".

**Edge cases:**

- The orchestrator can also steer the team lead. That steer shows as "orchestrator
  → tl-checkout". The page never lets the engineer address a team lead.
- If a send fails, the bubble shows "Not sent" with Retry and Discard (P12).
- If the host is down, Send is inert and the field keeps the text.
- If the engineer selects another team lead before a confirm, the bubble stays in
  the chat of the first team lead.
- During IME composition, Enter does not send.

### 5.6 Filling and resizing the centre

**User goal:** Give one centre pane the whole centre, or change the split.

**Entry condition:** The viewport is at least 768 px wide.

**Flow:**

1. The engineer presses Full on a pane header. That pane fills the centre.
2. The other pane collapses. The bar grows to 22 px and shows its label, for
   example "Since you last looked · 2 need you".
3. The engineer clicks the bar, or presses Enter on it. The split returns to the
   last top value.
4. To resize, the engineer drags the bar. The top value follows the pointer and
   clamps to 15%-85%. The first move from a full state restores the split.

**Edge cases:**

- A move under 4 px counts as a click.
- The drag keeps working when the pointer leaves the bar. The page captures the
  pointer until release.
- The Full button of a full pane reads "Restore" and restores the split (P15).
- A new message or item in the hidden pane updates the label and turns it warn.
  The pane never opens by itself.
- A window resize keeps the percentage.

### 5.7 Switching the team lead

**User goal:** Look at another team lead.

**Entry condition:** At least two team leads exist.

**Flow:**

1. The engineer clicks a row, or moves focus with Up and Down and presses Enter.
2. The old team lead's last-visit marker moves (P1). The new row shows loading.
3. The centre and the right column show skeletons, then the new data.
4. The layout, the split, and a full pane stay as they were.

**Edge cases:**

- A response for the old team lead that arrives late is dropped.
- A half-typed chat text stays in the field of the team lead that it belongs to.
  Each team lead keeps its own field text for the session.
- Items on a team lead that is not selected raise its badge count. The row
  flashes for `--hold-status`.

### 5.8 Losing the host

**User goal:** Understand that the page is out of date and recover.

**Entry condition:** The page is populated.

**Flow:**

1. No message arrives for `--hold-heartbeat`.
2. The pill reads "host down". The banner appears with the time of the last
   message.
3. Send, Allow, Deny, Answer…, and the card keys go inert.
4. The page tries to reconnect with the waits of `--hold-retry-max`.
5. A message arrives. The banner reads "Back online" for `--hold-ack`. The page
   reloads the snapshot of the selected team lead. Controls return.

**Edge cases:**

- Text typed while the host is down stays.
- A press that the host never saw does not replay on reconnect. The engineer
  presses again.
- After a reload, an Allow still rechecks the Reading, so a stale Allow gives
  DENY (Section 7.2).

---

## 6. Component Specifications

### 6.1 Page shell

**Dimensions:** The page fills the viewport. The header takes 40 px. The rest
holds the three columns.
**Position:** Columns are 250 px, 1fr, and 340 px (P17 gives the narrower sets).

```
┌──────────────────────────────────────────────────────────────┐
│ priority.dev  ● host on   3 team leads   2 need you          │
├──────────┬───────────────────────────────────┬───────────────┤
│ Team     │ Since you last looked        Full │ Done on its   │
│ leads    │  summary                          │ own           │
│          │  items that need you              │               │
│ tl-...   ├──────── grab bar ─────────────────┤ events,       │
│ tl-...   │ Conversation                 Full │ newest first  │
│ tl-...   │  chat                             │               │
│          │  [ message the orchestrator ]     │               │
└──────────┴───────────────────────────────────┴───────────────┘
```

**Behaviour:**

- The document never scrolls. Each pane owns its scroll (Section 11.3).
- At 1100 px and over, the columns keep their widths. The centre grows.
- The "N team leads" and "N need you" pills in the header count every team lead.
  The need-you pill is absent at zero.

### 6.2 Team lead list

**Dimensions:** 250 px wide. Each row is about 52 px tall.

**Behaviour:**

- Each row shows the name, a badge, and below it the task and the time of last
  activity.
- The badge reads "N need you", "working", "done", or "lost link". Text carries
  the meaning, not the colour alone.
- The order follows Section 2.3.
- A row is one button. Up and Down move focus. Enter and Space select.

### 6.3 Centre: panes and grab bar

**Dimensions:** The grid rows are the top pane, the bar, and the bottom pane. In
split the top pane takes the top value and the bar is 14 px. In a full state the
shown pane takes the rest, the hidden pane is 0, and the bar is 22 px.

**Behaviour:**

- Each pane header holds the title and a Full button. The top title is
  "<team lead> — since you last looked" with "last visit 09:12". The bottom title
  is "Conversation — <team lead>" with the text "you talk to the orchestrator".
- The bar label in a full state reads as follows. When the digest is full:
  "▾ Conversation — tl-checkout · 1 new message · click or drag to bring back".
  When the chat is full: "▴ Since you last looked · 2 need you · click or drag to
  bring back". The count text is live. At zero it reads "no new messages" or
  "nothing needs you".
- The bar is a separator with role `separator` and the ARIA value of the top
  percentage.

### 6.4 Top pane: Since you last looked

**Layout:**

```
┌─────────────────────────────────────────────────┐
│ tl-checkout — since you last looked   last visit 09:12  ⤢ Full │
├─────────────────────────────────────────────────┤
│▌09:12 → 09:47 · 6 actions on its own · 1 steer  │
│▌The team lead found the rounding error ...      │
│ ┌ QUESTION HELD · #3                     09:44 ┐│
│ │ ...                                          ││
│ └──────────────────────────────────────────────┘│
│ ┌ ASK · steer gate · #4  N2              09:47 ┐│
│ └──────────────────────────────────────────────┘│
└─────────────────────────────────────────────────┘
```

**Behaviour:**

- The summary always comes first. It never leaves.
- The items follow in the order of Section 2.3. A new item that sorts above the
  rows the engineer reads does not move them.
- The pane scrolls as one. The summary scrolls away with the rest.

### 6.5 Question card

**Behaviour:**

- Kind line "QUESTION HELD · #3" and the time.
- Each question lists its options with a marker: `[ ]` open, `[•]` picked on a
  single choice, `[x]` picked on a multi choice. The row "Other: o to type" ends
  each question.
- The draft box shows "▸ What will be sent". It shows two lines until the
  engineer opens it.
- The actions are `s` Send, `e` Edit, and `d` Decline to answer.
- The keys work when the card has focus, and they follow the Pi reader pane:
  Up and Down move the current option, Space and Enter pick it, the digits 1 to 9
  pick the nth option, o opens Other, s sends, and d declines. The key e is the
  addition of P8.

### 6.6 Steer-gate item

**Behaviour:**

- Kind line "ASK · steer gate · #4" or "DENY · steer gate · #4", the level chip,
  and the time.
- Body: "The orchestrator wants to steer: <text>" and the reason, for example "No
  rule matched, so the gate asks you." A DENY item names the rule id.
- The actions are Allow, Deny, and Answer….
- Answer… opens the Answer box under the actions. The box is one row, grows to
  four, and has its own Send.

### 6.7 Chat pane

**Behaviour:**

- Team lead turns and orchestrator messages sit left. The engineer's messages sit
  right. The first line of a bubble names the sender, for example "orchestrator →
  tl-checkout · 09:41", and the time.
- The list holds four kinds: team lead turns, orchestrator steers to the team
  lead, orchestrator messages to the engineer, and the engineer's messages. The
  steers that a rule allowed with no press also show here, and in the right
  column.
- The field and Send sit under the list. The placeholder reads "Message the
  orchestrator about tl-checkout".

### 6.8 Right column: Done on its own

**Behaviour:**

- Newest event first. Each event has a dot, a line with the time and the kind,
  and a text line.
- The kinds are shell, read, file edit, test run, and "steer, allowed by rule 5".
  Steers that a rule allowed with no press have a green dot.
- A steer that the engineer allowed by pressing does not show here. It shows in
  the chat only.
- The text wraps. It never truncates.

### 6.9 Colour roles

No token file exists for the Durable host front end. Slice 16 binds each role
below to a token when the front end starts. The mockup variable that sets each
role is in `ui-spec.jsonc`.

| Role | Used for |
|------|----------|
| `background` | Page |
| `surface-sunken` | Top pane |
| `card` | Items, bubbles of the team lead, the fields |
| `surface-selected` | Selected row |
| `surface-bar` and `surface-bar-active` | Grab bar at rest, and in a full state or on hover |
| `border` | Lines and dividers |
| `foreground` and `muted-foreground` | Text |
| `accent` | Selected row, summary rule, the current option marker, pills |
| `status-ok` | Host on, done, allowed steers, sent answers |
| `status-warn` | Needs you, held questions, ASK |
| `status-error` | Host down, DENY, failures |
| `team-lead` | Border of team lead bubbles |
| `chat-orchestrator` and `chat-engineer` | Bubbles of the orchestrator and the engineer |
| `ring` | Focus ring |

---

## 7. Error States and Edge Cases

### 7.1 Host down

**Scenario:** No message arrives for `--hold-heartbeat`.

**Handling:** The pill reads "host down". The banner says the page shows the
state of the last message and the items may be out of date. Send, Allow, Deny,
and Answer… go inert. The engineer can still read, scroll, resize, and type. The
page reconnects with back-off and reloads the snapshot on success.

### 7.2 Stale Reading on Allow

**Scenario:** The engineer presses Allow. The team lead has moved on, so the
Reading in the item is no longer the newest.

**Handling:** The host gives DENY, and nothing is sent. The item reads "Denied.
The team lead moved on, so this Reading is no longer the newest." It stays until
the engineer presses Dismiss. The orchestrator reads the new stop and may open a
new item.

### 7.3 A held question fails to send

**Scenario:** The host refuses the answer, or does not reply within
`--hold-send-timeout`.

**Handling:** The card reads "Not sent. Try again." The picks stay. Send is
active. The retry uses the same request id.

### 7.4 A chat message fails to send

**Scenario:** The host refuses a message, or does not confirm within
`--hold-send-timeout`.

**Handling:** The bubble reads "Not sent" with Retry and Discard. The text stays
on the bubble. A retry uses the same request id.

### 7.5 Token refused

**Scenario:** The gateway refuses the token of the page.

**Handling:** The page shows one message and no controls. The token never shows
on the page.

### 7.6 One pane fails to load

**Scenario:** The summary, the chat, or the activity list fails to load for the
selected team lead.

**Handling:** That pane shows one line and a Retry button. The other panes work.

### 7.7 An item closes on another channel

**Scenario:** The engineer answers the same item on Telegram. The host closes it.

**Handling:** The card or item reads "Answered on Telegram · 09:51" for
`--hold-ack`, then leaves. A press in flight gets the host result. A duplicate
shows "Already sent".

### 7.8 The summary prose fails

**Scenario:** The orchestrator does not write the prose.

**Handling:** The counts show. The prose line reads "No written summary. The
orchestrator did not answer."

### 7.9 A team lead link drops

**Scenario:** The link to the coding machine drops, and the team lead process
dies (ADR-0054, at most 30 s).

**Handling:** The row badge reads "lost link". The panes keep their old data. The
chat shows what the orchestrator writes about it.

### 7.10 Cases to Check

- No data: covered by the Empty states and by Section 3.1.
- More data than the layout holds: 200-row cap, "Show older", and the new-row pills.
- Network failure and timeout: Sections 7.1, 7.3, and 7.4.
- Concurrent action by two channels: Section 7.7.
- Permission denied: Section 7.5.
- A resource gone while open: a team lead that leaves the list while selected
  causes the default rule to select another, and the page says nothing else.
- Duplicate detection: the request id of each send. Applies.
- Maximum limits: the 200-row cap. A text limit on the chat field is not set.
  The gateway owns it.
- Circular references: not applicable.

---

## 8. Accessibility

### 8.1 Keyboard Navigation

The tab order follows the layout: the team lead list, the top pane region, its
items, the grab bar, the chat region, the chat field and Send, and the right
column. Each Full button sits in its pane header, before the pane body.

| Where | Keys |
|-------|------|
| Team lead list | Up and Down move focus. Enter and Space select. |
| Question card with focus inside | Up and Down move the current option. Space and Enter pick. 1 to 9 pick the nth option. o opens Other. e edits the draft. s sends. d declines. |
| Steer-gate item | Tab moves between Allow, Deny, and Answer…. Enter and Space press. Esc closes the Answer box. |
| Grab bar | Up and Down move 5%. Home and End go to 15% and 85%. Enter restores a full state. |
| Chat field | Enter sends. Shift+Enter adds a line. |
| Any text field | The single-letter card keys do nothing. Esc leaves the field. |

The single-letter keys work only while a card has focus. They never act at the
page level.

### 8.2 Screen Reader Support

- The header is a banner. The left column is a navigation named "Team leads". The
  top pane, the chat, and the right column are regions with the mockup labels:
  "Since you last looked", "Conversation", and "Done on its own".
- The top pane announces a new item politely: "New: question held, number 3, for
  tl-checkout". An N0 item announces assertively.
- The chat list has role `log` and announces new messages politely.
- The right column is not live. The NewPill announces "2 new events".
- The host pill and the banner have role `status`. The loss of the host announces
  once.
- The grab bar has role `separator`, an orientation, and a value.
- A row has `aria-current` when selected.

### 8.3 Colour Independence

- Row badges carry text: "N need you", "working", "done", "lost link".
- ASK and DENY carry their names. The level chip names N0, N1, or N2.
- Event kinds carry words: shell, read, file edit, test run, steer.
- The side of a bubble and its sender line carry the speaker.
- Resolved items carry words: Allowed, Denied, Sent, Not sent.
- The summary rule and the option marker `›` carry shape, not only colour.

### 8.4 Focus Management

- Selecting a team lead keeps focus on the row.
- Pressing Full keeps focus on the button, which now reads "Restore".
- Clicking the bar to restore moves focus to the bar.
- Answer… moves focus to the Answer box. Esc and Send move it back to Answer….
- Pressing o moves focus to the Other field. Enter and Esc move it back to the
  card.
- When an item leaves, focus moves to the next item. When none remains, it moves
  to the pane region.
- No container traps focus. The page has no dialog.

---

## 9. Responsive Considerations

### 9.1 Desktop (1100 px and over)

The three columns are 250 px, 1fr, and 340 px. The centre is at least 510 px wide. The Full buttons and the grab bar
exist. Hover states exist.

### 9.2 Tablet (768 px to 1099 px)

Below 1100 px the columns shrink to 190 px, 1fr, and 250 px (P17).
The centre keeps at least 328 px. The Full buttons and the grab bar stay. Touch
targets are 44 px tall. Hover states do not hold information.

### 9.3 Mobile (under 768 px)

The page shows one column and a tab bar with four tabs: Team leads, Since you
last looked, Conversation, and Done on its own. The page opens on "Since you last
looked" (P17).

- Selecting a team lead moves to the "Since you last looked" tab.
- The selected team lead name shows in a row under the header on every tab but the
  first.
- The "Since you last looked" tab shows the need-you count.
- The Full buttons and the grab bar are absent. Each pane is a tab.
- The chat field stays above the keyboard and above the safe area.
- The actions of an item wrap and are at least 44 by 44 px.
- No gesture exists beyond the tap and the scroll.

---

## 10. Animation Specifications

State changes live in Section 4.1. This table holds the rest.

| Animation | Where | Duration | Easing |
|-----------|-------|----------|--------|
| Skeleton pulse | The loading state of a pane | `--motion-skeleton` | ease-in-out |
| Row flash | A team lead row whose badge count rises | `--hold-status` | ease-out |
| Pill hold | A NewPill whose count changes | `--hold-status` | ease-out |

**Animation principles:** Keep a state change under 300 ms. Use ease-out to enter
and ease-in to exit. Suppress motion when the person sets a reduced-motion
preference.

---

## 11. Layering, Hit Targets, and Scroll Ownership

### 11.1 Layering

| Layer | Token | Surfaces | Collision rule |
|---|---|---|---|
| Pane | `--z-pane` | TeamLeadList, DigestPane, ChatList, ChatInput, ActivityPane | Panes never overlap. Each owns its box. |
| Pill | `--z-pill` | NewPill (chat), NewPill (right column) | A pill sits 12 px inside its pane edge. It never reaches the bar hit area. |
| Grab | `--z-grab` | GrabBar and its hit area | The hit area covers 5 px of each pane edge. It wins over pane content and over a pill. |
| Chrome | `--z-chrome` | AppHeader, HostBanner, MobileTabBar | Chrome never overlaps a pane. It takes its own row of the page grid. |

No dialog, toast, or popover exists. The Answer box and the draft edit field are
inline. Nothing floats above a pane except a pill.

### 11.2 Hit Targets

During a drag of the bar, the centre sets `pointer-events: none` on both panes. It
also sets `user-select: none`. The bar restores `pointer-events: auto`, and the
centre removes both settings on release. A real pointer thus never hits a button
under the drag, and the drag never selects text.

| Control | Element that receives the event | Clickable bounds | Ancestor pointer-events | Restored by |
|---|---|---|---|---|
| TeamLeadRow | The row button | The whole row, full column width | none | — |
| Option row of a QuestionCard | The row | The marker, the label, and the description, full card width | none | — |
| Other row of a QuestionCard | The row | The whole row | none | — |
| Send, Edit, Decline to answer | Each button | The button box, at least 28 px tall (44 px on touch) | none | — |
| Allow, Deny, Answer… | Each button | The button box, at least 28 px tall (44 px on touch) | none | — |
| Draft box arrow | The "What will be sent" header row | The whole header row | none | — |
| Answer box field and Send | The field, the button | The whole field. The button box. | none | — |
| Full button | The button | The button box, extended by padding to 24 by 24 px | none | — |
| GrabBar | The bar | 14 px of bar plus 5 px above and 5 px below, 24 px in all. 32 px when a pane is full. | The centre sets none on both panes during a drag | The bar restores auto |
| Chat Send | The button | The button box, at least 28 px tall (44 px on touch) | none | — |
| NewPill | The pill | The whole pill | none | — |
| Retry, Discard, Dismiss | Each button | The button box | none | — |
| Show older | The button | The whole row | none | — |
| MobileTab | The tab | The tab box, at least 44 px tall, a quarter of the width | none | — |

### 11.3 Scroll Ownership

Each scrolling surface sets `overscroll-behavior: contain`. A wheel at the end of
a pane does not move another surface. A surface that only clips uses
`overflow: clip`. It never uses `overflow: hidden`.

| Region | Owns the wheel and drag | Other surface | Overflow |
|---|---|---|---|
| The page | No surface | The page grid fills the viewport. The document never scrolls. | clip |
| Team lead column | The column | The page does not scroll | auto |
| Centre column | No surface | The centre grid does not scroll. Each pane inside it owns its own wheel | clip |
| DigestPane | The pane. The summary and the items scroll together | The centre and the chat do not scroll | auto |
| ChatList | The list. The header and the input stay fixed | The pane and the page do not scroll | auto |
| Chat list over the bottom edge | The list | A new message scrolls the list only while it is stuck | auto |
| Answer box and draft edit field | The field, after four rows | The item and the pane do not scroll while the field scrolls | auto |
| ActivityPane | The column | The page does not scroll | auto |
| GrabBar | The bar owns the drag | A wheel over the bar does nothing. Neither pane scrolls | clip |
| Narrow layout tab panel | The panel of the selected tab | The document does not scroll | auto |

The chat sticks to the bottom while the engineer stays within 24 px of it. A
message that the engineer sends always scrolls the list to the bottom. The right
column keeps its place when an event arrives.

---

## 12. Future Considerations

1. **A light theme.** The engineer approved only the dark mockup. The colour roles
   allow a second token set.
2. **An uber orchestrator.** Epic E9 puts it in the role of the one agent. The left
   column may then list orchestrators and not team leads.
3. **Allow on a DENY item.** This document sends Allow for both verdicts and lets
   the host decide. E5 and E6 should say whether a press may override a DENY rule.
   The page then hides Allow when it may not.
4. **The prose of the summary.** The E8 build must say which agent writes it, and
   at what cost.
5. **Search and filter in the chat and the right column.** Out of scope for the
   first page.
6. **A key to move between team leads.** The engineer may want one after use.
7. **Unread marks on team lead rows.** The row flash covers the first need.

---

## Document Validation Checklist

- [x] Every interactive component has a state table in Section 3.2.
- [x] Every component marks exactly one initial state.
- [x] Every timer names its arming event and its reset event. The heartbeat timer
  arms on each message and not on mount. The send timeout arms on the press.
- [x] Every control with a conditional existence appears in Section 3.3.
- [x] Every multi-valued setting appears in Section 2.3 with a default.
- [x] Every state change appears in Section 4.1 with a source and target state.
- [x] Every duration in Section 4.1 names a token from Section 4.2.
- [x] Every flow names its entry condition and its edge cases.
- [x] Every floating surface names a layer from Section 11.1.
- [x] Every control names its hit target element and its clickable bounds.
- [x] Every overlapping region names the surface that owns the gesture.
- [x] No section depends on the mockup for an answer. The mockup sets layout and
  content only. The label text of the bar, the initial state, the timers, the
  gating, and the defaults all come from this document.
