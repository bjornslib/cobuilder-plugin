# Chief page and inbox: Interaction Design Specification

**Version:** 0.1
**Date:** 2026-12-27
**Author:** drafted by an agent for Gate 2b. Not approved.
**Product document:** `01-product.md`

---

## 1. Overview

This document fixes what the new parts of the web page do over time. The page is
an engineer channel of the Durable host. No mockup exists. The parts use the
colours, the monospace type, and the columns of `web_page/page_style.css`.

The host runs on the studio. The page listens on a Unix socket
(board slice 38). You open it with the one command of that slice,
over a tunnel. The page loses its link when the studio stops.

The `openrig-borrowings` epics change the same page before this plan starts.
Check this document against the built page first.

### 1.1 Core Design Principles

1. **The page opens on the chief.** You talk to one orchestrator by default.
2. **A decision is never in Read.** It stays in Decide until it closes.
3. **Each entry names its source.** You never guess which orchestrator asks.
4. **A grant comes before its button.** You see each name before Confirm.
5. **Code states facts.** The page shows each count and state as the host sends it.
6. **Agent text is data.** The page inserts it as text only, redacted.

---

## 2. Information Architecture

### 2.1 Navigation Structure

```
priority.dev
|-- Work (default, opens on the chief)
|   |-- Orchestrators: chief, co-orchestrators, their team leads
|   |-- Inbox: Decide | Read | Working | Reminders | Handled
|   `-- Conversation with the chosen orchestrator
|-- Conversations: each orchestrator and each team lead
|-- Board: one board for each orchestrator
|-- Day report (openrig-borrowings E3)
`-- Settings: the config file (openrig-borrowings E7), plus the two limits
```

The address fragment holds the target. New forms are `#orc=<name>` and
`#inbox=<list>`.

### 2.2 Data Model

| Entity | Fields that the page shows | Source |
|---|---|---|
| Orchestrator | name, kind, goal, busy, open items, spend, target, next check | `GET /api/state` |
| Inbox entry | list, kind, source, level, time, text, due, reminder | `GET /api/inbox` |
| Start card | number, name, goal, repo, secret names, both models, hash | `GET /api/state`, and `GET /api/inbox` from slice 12 |
| Team lead | childId, owner, task, state, open items, spend, target | `GET /api/state` |
| Board thread | as today, for one orchestrator | `GET /api/board` |

A team lead belongs to one orchestrator. An entry comes from one record.

With a repo, the secret names of a card include `GITHUB_PERSONAL_ACCESS_TOKEN`.
Code derives it, as the launch of a repo job does today. It is no stored field.

Slice 2 adds the orchestrator list to the left column, above the team leads. It has
no selection before slice 11. Until slice 12, an open card shows in the item pane
(`digest_pane.js`) for each chosen team lead.

### 2.3 Declared Defaults

| Setting | Default value | Alternatives | Declared where |
|---|---|---|---|
| View at load | Work | The view of the fragment | `page_view.js` |
| Chosen orchestrator | The chief | Each co-orchestrator | This document |
| Inbox list | Decide | Read, Working, Reminders, Handled | This document |
| Order of Decide | N0, N1, N2, then oldest first | None | `inbox_entries.ts` |
| Order of other lists | Newest first. Reminders: next time first | None | `inbox_entries.ts` |
| Co-orchestrators at once | 5 | 1 or more | Config file `limits`, else the variable |
| Wake inputs each day | 50 for each orchestrator | 1 or more | Config file `limits` |
| Cost target | None | An amount above 0 | ADR-0061 |
| Next check | 1 hour after the last activity, or after a host start if later | None on the page | Epic C5 |

---

## 3. States

### 3.1 Screen States

| Screen and state | Trigger | What you see |
|---|---|---|
| Any, loading | Page load | Skeleton lines, as today |
| Any, host down | No answer for --hold-heartbeat | The host banner. The last data stays. Controls that send are inert |
| Any, refused token | The host answers 401 | The page gate, as today |
| Work, one orchestrator | No co-orchestrator | The list holds the chief only |
| Work, after a studio start | The host restored the records | Each open co-orchestrator, with its team leads as stopped |
| Inbox, empty | No entry in a list | "Nothing here." |
| Inbox, error | The request fails | "The inbox did not load." and Retry |
| Inbox, more than fits | Many entries | The top pane scrolls |
| Conversation, unknown orchestrator | A fragment names none | The chief, and a note |

### 3.2 Component States

#### OrchestratorRow

One orchestrator in the left column, with its team leads below it.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Name, goal line, `busy` or `idle`, and "n need you". The chief is first. | Yes | Not applicable. |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | The browser press style only. | No | Not applicable. |
| `selected` | Border `--accent`, surface `--surface-selected`, `aria-current` true. The chief is selected first. | No | Not applicable. |
| `disabled` | Not applicable. | No | Not applicable. |
| `loading` | Two skeleton rows before the first state read. | No | Starts when the page loads. Ends when the first read ends. |
| `error` | State `stopped at cost target` in `--status-error`. | No | Not applicable. |
| `empty` | No team lead: "No team leads yet." | No | Not applicable. |
| `transient` | A closed co-orchestrator leaves the list at the next read, with no flash. | No | Not applicable. |

#### InboxTabs

Decide, Read, Working, Reminders, and Handled, each with its count.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | A tab that is not current: border `--border`. | No | Not applicable. |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | The browser press style only. | No | Not applicable. |
| `selected` | Border and text `--accent`, `aria-selected` true. Decide is current first. | Yes | Not applicable. |
| `disabled` | Not applicable. | No | Not applicable. |
| `loading` | Not applicable. | No | Not applicable. |
| `error` | The count reads "?" when the inbox did not load. | No | Not applicable. |
| `empty` | The count reads 0. The tab stays. | No | Not applicable. |
| `transient` | Not applicable. | No | Not applicable. |

#### InboxEntry

One entry of a list: source, kind, level, time, and text as data.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Border `--border`. A `decide` entry uses `--status-warn`. | Yes | Not applicable. |
| `hover` | Not applicable. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | Not applicable. | No | Not applicable. |
| `selected` | An open answer box. It replaces the actions. | No | Not applicable. |
| `disabled` | The host is down. Each control of the entry is inert at half opacity. | No | Not applicable. |
| `loading` | The pressed control reads "Sending…". | No | Starts when you press the control. Ends when the host answers, or --hold-send-timeout ends. |
| `error` | Red line: "Not sent. Try again." The typed text stays. | No | Not applicable. |
| `empty` | The list says "Nothing here." | No | Not applicable. |
| `transient` | A stale Allow: "The Reading changed, so nothing was sent." | No | Not applicable. |

#### StartCard

A `decide` entry that shows each name before its Confirm button.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Name, goal, repo, secret names, both models, cost target field. | Yes | Not applicable. |
| `hover` | Not applicable. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | Not applicable. | No | Not applicable. |
| `selected` | Not applicable. | No | Not applicable. |
| `disabled` | The host is down. Confirm and Reject are inert. | No | Not applicable. |
| `loading` | Both buttons are inert. Confirm reads "Starting…". | No | Starts when you press the control. Ends when the host answers, or --hold-send-timeout ends. |
| `error` | The exact reason, such as "5 co-orchestrators already run." The card stays. | No | Not applicable. |
| `empty` | Not applicable. | No | Not applicable. |
| `transient` | "Started." Then the card moves to Handled. | No | Starts when the host confirms. Ends after --hold-ack. |

#### EntryAction

Answer, Allow, Deny, Dismiss, Confirm, Reject, Raise, and Stop.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Border `--border`. | Yes | Not applicable. |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | The browser press style only. | No | Not applicable. |
| `selected` | Not applicable. | No | Not applicable. |
| `disabled` | The host is down. Send is also inert while the box is blank. | No | Not applicable. |
| `loading` | The label reads "Sending…". | No | Starts when you press the control. Ends when the host answers, or --hold-send-timeout ends. |
| `error` | Not applicable. | No | Not applicable. |
| `empty` | Not applicable. | No | Not applicable. |
| `transient` | Not applicable. | No | Not applicable. |

#### ReminderControl

Due date, snooze, and reminder of one entry. Also "Mark read".

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | A small button "Later" and, in Read, "Mark read". | Yes | Not applicable. |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | The browser press style only. | No | Not applicable. |
| `selected` | An open row with date and time fields, Set, and Clear. | No | Not applicable. |
| `disabled` | The host is down. | No | Not applicable. |
| `loading` | Set reads "Saving…". | No | Starts when you press the control. Ends when the host answers, or --hold-send-timeout ends. |
| `error` | "Not saved." with the reason. The fields keep their values. | No | Not applicable. |
| `empty` | No time set: the fields are blank. | No | Not applicable. |
| `transient` | "Saved." | No | Starts when the host saves. Ends after --hold-ack. |

#### CostField

The spend and target of one goal, on its row and on a start card.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | "$x of $y" and a bar. | No | Not applicable. |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | Not applicable. | No | Not applicable. |
| `selected` | A number field with Set and Clear. | No | Not applicable. |
| `disabled` | The host is down. | No | Not applicable. |
| `loading` | "Saving…". | No | Starts when you press the control. Ends when the host answers, or --hold-send-timeout ends. |
| `error` | "Enter an amount above 0." or the reason of the host. | No | Not applicable. |
| `empty` | "No target" and the spend. This is the first state. | Yes | Not applicable. |
| `transient` | "Some spend is not counted" with the sources, under the bar. | No | Not applicable. |

#### LimitFields

"Co-orchestrators at once" and "Wake inputs each day" on the Settings tab.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | The number in use, with its source: the file, a variable, or the default. | Yes | Not applicable. |
| `hover` | Not applicable. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | Not applicable. | No | Not applicable. |
| `selected` | Not applicable. | No | Not applicable. |
| `disabled` | The host is down. | No | Not applicable. |
| `loading` | Save reads "Saving…". | No | Starts when you press the control. Ends when the host answers, or --hold-send-timeout ends. |
| `error` | "Enter a whole number of 1 or more.", or "The file changed. Load the page again." | No | Not applicable. |
| `empty` | A blank field leaves the value out of the file. | No | Not applicable. |
| `transient` | "Saved." | No | Starts when the host saves. Ends after --hold-ack. |

#### BoardChoice

The orchestrator whose board or conversation the view shows.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | A choice that is not current: border `--border`. | No | Not applicable. |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | The browser press style only. | No | Not applicable. |
| `selected` | Current choice: border `--accent`, `aria-pressed` true. The chief is current first. | Yes | Not applicable. |
| `disabled` | Not applicable. | No | Not applicable. |
| `loading` | The list below shows skeleton lines. | No | Starts when the page asks. Ends when the answer arrives, or --hold-send-timeout ends. |
| `error` | "The board did not load." and Retry. | No | Not applicable. |
| `empty` | "No threads yet." | No | Not applicable. |
| `transient` | Not applicable. | No | Not applicable. |

#### StopButton

"Stop <name>" below the row of each open co-orchestrator, outside the row button. It
needs no selection.

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| `default` | Text `--status-error`. The chief has no such button. | Yes | Not applicable. |
| `hover` | Border turns `--accent`. Pointer cursor. | No | Not applicable. |
| `focus-visible` | 2 px ring in `--ring`, 2 px offset. | No | Not applicable. |
| `pressed` | The browser press style only. | No | Not applicable. |
| `selected` | A confirm row: "Stop <name> and its n team leads?" | No | Not applicable. |
| `disabled` | The host is down. | No | Not applicable. |
| `loading` | "Stopping…". | No | Starts when you press the control. Ends when the host answers, or --hold-send-timeout ends. |
| `error` | "Not stopped." with the reason. | No | Not applicable. |
| `empty` | Not applicable. | No | Not applicable. |
| `transient` | Not applicable. | No | Not applicable. |

### 3.3 Visibility Gating

| Control | Renders when | Removed when |
|---|---|---|
| Start card entry | A card is open | You confirm or reject it |
| Allow and Deny | A gate item, a held post, or a held start is open | The item closes |
| Raise and Stop on a cost item | A goal is at its target | You raise, clear, or stop |
| Answer box | You press Answer | Escape, or the host takes the answer |
| "Mark read" | The entry is in Read | It moves out |
| "Later" | The entry is open | It closes |
| Stop button | The row is an open co-orchestrator | The row is the chief, or it closes |
| Answer and Dismiss on a stuck item | A `stuck` item is open | The item closes |
| "Some spend is not counted" | A source is not counted | All are counted |
| "Not enforced yet" | A target is set before slice 21 | Slice 21 |

A control that is inert stays visible. The host down state never removes one.

---

## 4. Transitions

### 4.1 Transition Table

| Trigger | From | To | Duration | Easing | Guard or reset |
|---|---|---|---|---|---|
| Choose an orchestrator | row default | row selected | `--motion-none` | none | A late answer for another one is dropped |
| Choose a list | tab default | tab selected | `--motion-none` | none | The open answer box keeps its text |
| State read holds a new item | absent | entry default | `--motion-none` | none | The focused field keeps focus and text |
| Press Answer | entry default | selected | `--motion-none` | none | Focus moves to the field |
| Escape | selected | entry default | `--motion-none` | none | Focus returns to Answer |
| Press an action | entry | loading | `--motion-fade` | ease-out | The host must be up |
| Host takes it | loading | absent, Handled | `--motion-none` | none | Counts change at once |
| Host does not answer | loading | error | `--motion-fade` | ease-out | The typed text stays |
| Press Confirm | StartCard default | loading | `--motion-fade` | ease-out | One press only |
| Host starts it | loading | transient | `--motion-fade` | ease-out | The new row appears |
| Press Set on a time or an amount | selected | loading | `--motion-fade` | ease-out | The value must be valid |
| Press Save settings | LimitFields default | loading | `--motion-fade` | ease-out | Fields stay editable |
| Press Stop | StopButton default | selected | `--motion-none` | none | A second press stops |
| Choose a board | BoardChoice default | loading | `--motion-none` | none | The open thread closes |

### 4.2 Timing Tokens

| Token | Value | Used for |
|---|---|---|
| `--motion-none` | 0 ms | Data changes |
| `--motion-fade` | 200 ms | Colour and status changes, as today |
| `--motion-skeleton` | 1500 ms | Skeleton pulse |
| `--hold-poll` | 2000 ms | Wait between state reads, as today |
| `--hold-heartbeat` | 15000 ms | Silence before the host reads as down, as today |
| `--hold-send-timeout` | 10000 ms | Wait for a send or a load |
| `--hold-ack` | 1800 ms | Dwell of "Saved." and "Started." |

---

## 5. Interaction Flows

### 5.1 Start a co-orchestrator

Entry: you give the chief a second goal. The card shows in Decide. You read the
goal and each name. You may type a cost target (from slice 20). Confirm starts it.
Edge: a second Confirm from another tab says "Already started."
Edge: a studio stop can lose the last write. The card then shows again, and you
confirm it again.

### 5.2 Answer an item

Entry: Decide holds an item. You press Answer, type, and Send. The host sends the
words to the owner of the item. The answer to an Engineer question goes to the
team lead as typed, and the owner gets one note. Edge: the item closed meanwhile, so the box keeps
your text and says so.

### 5.3 Meet a cost target

Entry: a goal reaches its target. One entry offers Raise and Stop. Raise opens the
amount field. Edge: your message to that orchestrator is refused with the reason.

### 5.4 Read a board or a team lead

Entry: you choose an orchestrator, then Board or Conversations. Nothing marks a
thread read for an agent.

---

## 6. Component Specifications

### 6.1 Inbox entry

Line 1: `<orchestrator> · <team lead>`, kind, level, time. Then the text, at most
6 rows, then the actions. The text is a data block.

### 6.2 Start card

The rows come in this order: name, goal, repo, secrets, orchestrator model, team
lead model, cost target, then Confirm and Reject.

### 6.3 Orchestrator row

Line 1: name and "n need you". Line 2: goal, one row. Line 3: spend and target.
Line 4: next check. Team lead rows sit below it with an indent.

---

## 7. Error States and Edge Cases

### 7.1 Model text must not become a grant

The answer that the page sends holds the entry key and your words only. It holds
no entry text. Each name in a card goal is refused before the card shows.

### 7.2 Cases to Check

| Case | What you see |
|---|---|
| A card name is taken | The proposal is refused, and no card shows |
| The cap is reached at Confirm | The reason on the card. The card stays open |
| The orchestrator closed while you type | "This orchestrator stopped. Nothing was sent." |
| Two tabs press one item | One press. The other tab says "Already done." |
| The studio stops while the page is open | The host banner. Nothing sends until the studio starts again |
| You press Allow for a stopped team lead | The host starts it, then sends once, as board slice 36 does |

---

## 8. Accessibility

### 8.1 Keyboard Navigation

Tab order: header, orchestrator list, inbox tabs, entries, composer. Arrow keys
move between inbox tabs. Escape closes an open box.

### 8.2 Screen Reader Support

The tabs use `role="tablist"`. A count is part of the tab label. A new `decide`
entry is announced once through a polite live region.

### 8.3 Colour Independence

Each state has words: `busy`, `idle`, `stopped at cost target`, and the level.

### 8.4 Focus Management

A closed entry moves focus to the next entry, else to the list tab.

---

## 9. Responsive Considerations

### 9.1 Desktop (over 1200 px)

The three columns of today.

### 9.2 Tablet (768 px to 1200 px)

The narrower columns of today.

### 9.3 Narrow windows (under 768 px)

The page has no phone layout today. Each new part wraps inside 390 px of its own
width.

---

## 10. Animation Specifications

Only the colour fade of `--motion-fade` and the skeleton pulse. With reduced
motion, both stop.

---

## 11. Layering, Hit Targets, and Scroll Ownership

### 11.1 Layering

| Layer | Token | Surfaces | Collision rule |
|---|---|---|---|
| Chrome | `--z-chrome` | Header, host banner | Never covers a pane |
| Panel | `--z-panel` | Columns and panes | Grid cells that do not overlap |
| Overlay | `--z-overlay` | Page gate | Covers all |

### 11.2 Hit Targets

No ancestor of these controls sets `pointer-events: none`, except a pane during a
drag, as today.

| Control | Element that receives the event | Clickable bounds | Ancestor pointer-events |
|---|---|---|---|
| Orchestrator row | The row button | The whole row | None set |
| Inbox tab | The button | The bordered box | None set |
| Entry action | The button | The bordered box | None set |
| Confirm and Reject | The button | The bordered box | None set |
| Later, Mark read | The button | The bordered box | None set |
| Cost amount and limit fields | The `input` | The field and its `label` | None set |
| Board choice | The button | The bordered box | None set |
| Stop button | The button | The full column width | None set |

### 11.3 Scroll Ownership

| Region | Owns the wheel and drag | Other surface |
|---|---|---|
| Page | No surface | The document does not scroll |
| Orchestrator column | The column | Nothing else moves |
| Top pane | The inbox list | The tabs stay |
| Conversation | The message list | The composer stays |
| Board view | The thread list or the post list | The choice row stays |

---

## 12. Future Considerations

1. Allow and Deny on Telegram.
2. A mark for all entries of Read.
3. A search across the conversations of every orchestrator.
