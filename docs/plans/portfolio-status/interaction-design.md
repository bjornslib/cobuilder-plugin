# Portfolio status: Interaction Design Specification

**Version:** 1.0
**Date:** 2026-12-14
**Author:** Claude, for the engineer
**Product document:** `01-product.md`

No design image or mockup exists for this feature. The task for Gate 2b was to derive the specification from `docs/architecture/designs/portfolio-status/contracts.md` and the existing viewer components, with no new visual style. Each component below names the existing component that it reuses. The engineer may supply a mockup before approval, and a mockup would replace the layout notes and keep the states.

---

## 1. Overview

The feature adds three screens to the viewer. `#/portfolio` lists the portfolios of the index. `#/portfolio/<name>` shows one portfolio, with its outcome, its evidence line, its members, and the epic rows of each member. `#/board?portfolio=<name>` is the Kanban board of ADR-0050 scoped to one portfolio. All three are read only. They read the entity `portfolio` of `data/index.json`, and they compute no state.

This document covers the states, the transitions, the gating, and the defaults of these three screens. It also covers the one card for designs with an unread stage, which sits on the Work drawer and the program board. It does not cover the fold, the evidence commands, or the existing screens, except where the portfolio screens change them.

### 1.1 Core Design Principles

1. **Read, never derive.** A screen shows the state word of the entity. It never computes a state, a count, or a status.
2. **One state for one epic.** The page, the board, and the epic page show the same word. The word comes from `joins.epic_status`.
3. **Say what you do not know.** A degraded report shows its evidence line and its repair steps. A missing fact reads as a stated fact, never as an empty gap.
4. **Reuse the board.** The scoped board reuses the columns, cards, chips, and address codec of ADR-0050. It adds no style.
5. **The address keeps the view.** A reload of a portfolio address gives the same view.

### 1.2 What this design does not carry

- No write control. A drift line shows its repair command as text with the existing copy button. The screen never runs it.
- No drag and drop, and no change of state from the page or the board.
- No nested portfolio, and no view of a program that is in two portfolios.
- No chart. The headline counts and the member table carry the numbers.

---

## 2. Information Architecture

### 2.1 Navigation Structure

```
Viewer
├── #/                                   the Work drawer opens over an empty pane
├── #/board                              the program board (ADR-0050)
│   ├── #/board?program=<id>             the epic board of one program
│   ├── #/board?orphans=1                the No program board
│   └── #/board?portfolio=<name>         the scoped board (new)
│       └── &member=<program>            one member (new)
├── #/portfolio                          the list of portfolios (new)
│   └── #/portfolio/<name>               one portfolio (new)
│       └── an epic row opens #/<program>/build/epics/<epic>
└── #/<work>/...                         the existing work routes
```

A design named `portfolio` loses its address to the page, as a design named `board` loses it to the board.

### 2.2 Data Model

The screens read the entity `portfolio`. The fields that a screen reads are:

- `name`, `title`, `outcome`, `status` (`ok` or `invalid`), and `reason` when invalid.
- `evidence`: `tracker` (`ok`, `unreadable`, or `none`), `reason`, and `merged_pull_requests` (a date or null).
- `members[]`: `program`, `stage`, `stage_source`, `left`, `counts_as`, and `slices`, a count for each of the seven states.
- `epics[]`: `id`, `member`, `state`, `board_state`, `marks`, `evidence`, and the counts of its slices.
- `slices[]`: `id`, `epic`, `member`, `n`, `title`, `state`, `marks`, and `evidence`.
- `totals`, `score`, `hours`, `drift[]`, `unmatched_pull_requests[]`, and `warnings[]`.

The seven states are `cut`, `merged`, `integrated`, `validated`, `in progress`, `planned`, and `unknown`. An epic may also read `merged by pull request`. The six marks are `table drift`, `tracker unreadable`, `closed early`, `partial merge`, `integrated`, and `escalated`.

### 2.3 Declared Defaults

| Setting | Default value | Alternatives | Declared where |
|---------|---------------|--------------|----------------|
| Screen on `#/portfolio` | The list | One portfolio, by name | `shell/portfolio/address.ts` |
| Scope of the board | The program board (`#/board`) | The scoped board, by `portfolio` | `shell/board/address.ts` |
| Cards on the scoped board | `epics` | `slices` | the address key `cards` |
| Hidden columns on the scoped board | None. All five columns show | Any subset that keeps one column visible | the address key `hide` |
| Member filter | None. Every member shows | One member, by `member` | the address key `member` |
| Search text | Empty | Any text | the address key `q` |
| Epic card slice list | Collapsed | Expanded | component state |
| Member rows on the page | Expanded | Collapsed | component state |
| Top bar link to `#/portfolio` | Absent when the index holds no portfolio | Present when it holds one | `shell/app/topBarProps.ts` |
| Theme | Light | Dark | the shell's theme state |

---

## 3. States

### 3.1 Screen States

| Screen | State | Trigger | What the person sees |
|--------|-------|---------|----------------------|
| List | Loading | The index loads | The shell's loading state |
| List | Populated | The index holds a portfolio | One row for each portfolio, with title, outcome, status, and a link |
| List | Empty | The index holds no portfolio | "No portfolio file exists in docs/architecture/portfolios." with the path |
| List | Unknown name | The address names no portfolio | The list, with a notice that names the value |
| Page | Populated | The portfolio has `status: "ok"` | The outcome, the evidence line, the headline, the member table, and the epic rows |
| Page | Degraded | `evidence.tracker` is `unreadable` or `none` | The page as above, with the evidence header and the repair steps above the headline |
| Page | Invalid | `status: "invalid"` | The reason in place of the counts and the rows |
| Scoped board | Populated | The portfolio has `status: "ok"` | Five columns of epic cards, each with a member tag |
| Scoped board | Degraded | `evidence.tracker` is not `ok` | The same board, with the evidence line and the warning count in the header |
| Scoped board | Invalid | `status: "invalid"` | The reason in place of the columns |
| Scoped board | Unknown name | The `portfolio` value is not in the index | The program board, with a notice that names the value |
| Scoped board | Unknown member | The `member` value is not a member | The full portfolio board, with a notice that names the value |
| Scoped board | No match | The search matches no card | The board's no-match sentence and the Clear control |
| Unread card | Shown | A design has `stage: null` | One card above the lanes and above the program columns |

### 3.2 Component States

State vocabulary: `default`, `hover`, `focus-visible`, `pressed`, `selected`, `disabled`, `loading`, `error`, `empty`, `transient`. A state that does not apply reads "not applicable".

#### Top bar portfolio link

Reuses `KanbanLink` of `shell/topBar/buttons.tsx`.

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | Icon button, `bg-surface`, `text-ink-mid` | Yes | Not applicable |
| Hover | `bg-surface-2` | No | Not applicable |
| Focus-visible | The outline ring of `FOCUS_RING` | No | Not applicable |
| Pressed | Not applicable, a link | No | Not applicable |
| Selected | `bg-accent-wash text-accent-deep` and `aria-current="page"` on a portfolio address | No | Not applicable |
| Disabled | Not applicable. The link is absent when the index holds no portfolio (section 3.3) | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | Not applicable | No | Not applicable |
| Empty | Not applicable | No | Not applicable |
| Transient | Not applicable | No | Not applicable |

#### Portfolio list row

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | A row with title, outcome, status chip, and counts | Yes | Not applicable |
| Hover | `bg-surface-2` | No | Not applicable |
| Focus-visible | The outline ring | No | Not applicable |
| Pressed | `bg-surface-3` | No | Not applicable |
| Selected | Not applicable | No | Not applicable |
| Disabled | Not applicable | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | The status chip reads `invalid`, and the row shows the reason | No | Not applicable |
| Empty | Not applicable | No | Not applicable |
| Transient | Not applicable | No | Not applicable |

#### Member table row

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | Expanded: the member name, stage, counts, and its epic rows | Yes | Not applicable |
| Hover | `bg-surface-2` on the head | No | Not applicable |
| Focus-visible | The outline ring on the head toggle | No | Not applicable |
| Pressed | `bg-surface-3` on the head | No | Not applicable |
| Selected | Collapsed: the head only, with `aria-expanded="false"` | No | Not applicable |
| Disabled | Not applicable | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | A member with a warning shows the warning under its head | No | Not applicable |
| Empty | A member with no counted epic reads "No epic is counted for this member." | No | Not applicable |
| Transient | Not applicable | No | Not applicable |

#### Epic row (page)

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | The label, the state word with its shape, the mark chips, and the evidence label | Yes | Not applicable |
| Hover | `bg-surface-2` and an underline on the label | No | Not applicable |
| Focus-visible | The outline ring on the link | No | Not applicable |
| Pressed | `bg-surface-3` | No | Not applicable |
| Selected | Not applicable | No | Not applicable |
| Disabled | A row with no epic page shows no link and a title that says why | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | Not applicable | No | Not applicable |
| Empty | Not applicable | No | Not applicable |
| Transient | Not applicable | No | Not applicable |

#### Epic card (scoped board)

Reuses `EpicCard` of `shell/board/epicCard.tsx`, with a member tag and the mark chips.

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | The card with the epic label, the member tag, the status pill, and the chips. The slice list is collapsed | Yes | Not applicable |
| Hover | `bg-surface-2` on the head | No | Not applicable |
| Focus-visible | The outline ring on the head link and on the pips toggle | No | Not applicable |
| Pressed | `bg-surface-3` on the pips toggle | No | Not applicable |
| Selected | The slice list is expanded | No | Not applicable |
| Disabled | Not applicable | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | Not applicable. A mark chip carries a fault | No | Not applicable |
| Empty | An epic with no slice shows no pips row | No | Not applicable |
| Transient | The slice list grows on `--motion-panel` | No | Starts on the toggle press and ends after `--motion-panel` |

#### Mark chip

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | A small chip with the mark text. The drift chip also holds the repair command in a `code` span | Yes | Not applicable |
| Hover | Not applicable, a label | No | Not applicable |
| Focus-visible | Not applicable, no control | No | Not applicable |
| Pressed | Not applicable | No | Not applicable |
| Selected | Not applicable | No | Not applicable |
| Disabled | Not applicable | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | Not applicable | No | Not applicable |
| Empty | Not applicable | No | Not applicable |
| Transient | Not applicable. The copy button of the repair command reuses the copy notice of ADR-0050 | No | Starts on the copy press and ends after `--hold-ack` |

#### Unknown and Cut column

Reuses the column of `shell/board/columns.tsx` and the badge classes `planned` and `superseded`.

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | A column with its head, its count, and its cards | Yes | Not applicable |
| Hover | Not applicable on the column. The Hide button follows ADR-0050 | No | Not applicable |
| Focus-visible | The outline ring on the Hide button | No | Not applicable |
| Pressed | Not applicable | No | Not applicable |
| Selected | Not applicable | No | Not applicable |
| Disabled | The Hide button is disabled on the last visible column | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | Not applicable | No | Not applicable |
| Empty | The column stays, with the text "No epic is unknown." or "No epic is cut." | No | Not applicable |
| Transient | Not applicable | No | Not applicable |

#### Evidence header

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | A line, for example "Evidence: tracker ok. Merged pull requests: file dated 2026-12-14" and the warning count | Yes | Not applicable |
| Hover | Not applicable | No | Not applicable |
| Focus-visible | Not applicable | No | Not applicable |
| Pressed | Not applicable | No | Not applicable |
| Selected | Not applicable | No | Not applicable |
| Disabled | Not applicable | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | The line reads "Evidence: tracker unreadable (no database)" and the repair steps show below it | No | Not applicable |
| Empty | With no evidence file, the line reads "Merged pull requests: no evidence file" | No | Not applicable |
| Transient | Not applicable | No | Not applicable |

#### Unread stage card

| State | Visual treatment | Initial | Timer arming |
|-------|------------------|---------|--------------|
| Default | One card with the count, the design names, and one line that names the cause | Yes | Not applicable |
| Hover | Not applicable, no control | No | Not applicable |
| Focus-visible | Not applicable | No | Not applicable |
| Pressed | Not applicable | No | Not applicable |
| Selected | Not applicable | No | Not applicable |
| Disabled | Not applicable | No | Not applicable |
| Loading | Not applicable | No | Not applicable |
| Error | Not applicable | No | Not applicable |
| Empty | Not applicable. The card is absent when no design is unread | No | Not applicable |
| Transient | Not applicable | No | Not applicable |

### 3.3 Visibility Gating

| Control | Renders when | Removed when |
|---------|--------------|--------------|
| Top bar link to `#/portfolio` | The index holds at least one portfolio | The index holds none |
| Evidence header repair steps | `evidence.tracker` is `unreadable` or `none` | The tracker reads `ok` |
| Drift list | `drift[]` holds a line | `drift[]` is empty |
| Left list | A member has a `left` value | No member has one |
| Programs in no portfolio | A program belongs to no portfolio | Every program belongs to one |
| Epic row link | The index holds a design with the member id | The member is a plan folder with no design |
| Unread stage card | A design has `stage: null` | No design has a null stage |
| Member filter notice | The `member` value is not a member | The address changes |
| Unknown and Cut columns | Always, on the scoped board | Never. The Hide button collapses a column to a rail |
| Copy button of a repair command | A drift line holds a repair command | The line holds none |

---

## 4. Transitions

### 4.1 Transition Table

| Trigger | From | To | Duration | Easing | Guard or reset |
|---------|------|----|----------|--------|----------------|
| Press the top bar link | Any screen | List | none | none | The address changes, and the shell routes by the hash |
| Press a portfolio row | List | Page | none | none | The address becomes `#/portfolio/<name>` |
| Press an epic row | Page | Epic page | none | none | The address becomes `#/<program>/build/epics/<epic>` |
| Press the link to the board | Page | Scoped board | none | none | The address becomes `#/board?portfolio=<name>` |
| Press a member link | Page | Scoped board, narrowed | none | none | The address adds `member=<program>` |
| Press the pips toggle | Collapsed | Expanded | `--motion-panel` | `--ease` | A second press collapses it |
| Press Hide on a column | Column | Rail | `--motion-panel` | `--ease` | The last visible column refuses |
| Press a rail | Rail | Column | `--motion-panel` | `--ease` | Not applicable |
| Press the Cards switch | `epics` | `slices` | `--motion-panel` | `--ease` | The address keeps `cards=slices` |
| Type in the Find field | Any | Narrowed | none | none | The address keeps `q` |
| Press copy on a repair command | Default | Notice shown | `--motion-notice` | `--ease` | The notice leaves after `--hold-ack` |
| Press the member toggle | Expanded | Collapsed | `--motion-panel` | `--ease` | A second press expands it |
| Reload | Any | The same view | none | none | The address holds the whole view |

### 4.2 Timing Tokens

Every token already exists in `src/index.css`. This design adds none.

| Token | Value | Used for |
|-------|-------|----------|
| `--motion-hover` | 150 ms | Hover and press colour changes |
| `--motion-panel` | 180 ms | Column hide and show, slice list and member row expand and collapse |
| `--motion-notice` | 140 ms | The copy notice enter and leave |
| `--hold-ack` | 1800 ms | The dwell of the copy notice |

Reduced motion sets every token to 0 ms, as the board does.

---

## 5. Interaction Flows

### 5.1 Open the list from the top bar

**User goal:** See which portfolios the index holds.

**Entry condition:** The index holds at least one portfolio.

**Flow:**

1. The person presses the portfolio link in the top bar.
2. The address becomes `#/portfolio`, and the pane shows the list.
3. The link shows the selected state.

**Edge cases:**

- If the index holds no portfolio, the link is absent. A typed `#/portfolio` shows the empty state.
- If the index loads slowly, the shell's loading state shows first.

### 5.2 Read one portfolio

**User goal:** Learn the status of the build.

**Entry condition:** The index holds the portfolio.

**Flow:**

1. The person presses a row of the list.
2. The page shows the outcome, the evidence line, and the headline.
3. The person reads the member table. Each member shows its stage and its counts.
4. The person reads the epic rows of a member.

**Edge cases:**

- If the portfolio is invalid, the reason replaces the counts and the rows.
- If the tracker is unreadable, the evidence header and the repair steps show above the headline.
- If a member has no design, its epic rows show with no link.

### 5.3 Open an epic from the page

**User goal:** See the epic in full.

**Entry condition:** The epic row has a link.

**Flow:**

1. The person presses the epic row.
2. The address becomes `#/<program>/build/epics/<epic>`.
3. The epic page shows the same state word as the row.

**Edge cases:**

- If the person presses back, the page shows with the same view.

### 5.4 Open the scoped board

**User goal:** See every epic of the portfolio as a board.

**Entry condition:** The portfolio has `status: "ok"`.

**Flow:**

1. The person presses the board link on the page.
2. The address becomes `#/board?portfolio=<name>`.
3. The board shows five columns. Each epic card carries its member tag.

**Edge cases:**

- If the value is not in the index, the program board shows with a notice.
- If the portfolio is invalid, its reason replaces the columns.

### 5.5 Switch to slices

**User goal:** See every slice.

**Entry condition:** The scoped board shows.

**Flow:**

1. The person presses the Cards switch.
2. The address adds `cards=slices`.
3. Each column lists the counted slices, grouped by epic. The member tag sits on the group head.

**Edge cases:**

- A slice with the mark `escalated` sits in In progress.
- The shown count equals the slice total of the entity.

### 5.6 Narrow to one member

**User goal:** See one member only.

**Entry condition:** The scoped board shows.

**Flow:**

1. The person presses a member link on the page, or types the key in the address.
2. The board shows the cards of that member only, and the header counts follow.

**Edge cases:**

- An unknown member shows the full board with a notice.

### 5.7 Copy a repair command

**User goal:** Fix a drift line.

**Entry condition:** A drift line holds a repair command.

**Flow:**

1. The person presses the copy button of the line.
2. The command goes to the clipboard, and the notice "Copied" shows for `--hold-ack`.

**Edge cases:**

- If the clipboard refuses, the notice reads "Copy failed" and holds the command in a selectable `code` block. It stays until Close or Escape.

### 5.8 Search the scoped board

**User goal:** Find an epic or a slice.

**Entry condition:** The scoped board shows.

**Flow:**

1. The person types in the Find field.
2. The cards narrow, and the address keeps `q`.

**Edge cases:**

- If no card matches, the no-match sentence and the Clear control show.

---

## 6. Component Specifications

Every component reuses an existing one. The layout classes come from the neighbours that the spec names, and the colours are the viewer's own tokens.

### 6.1 List page

**Dimensions:** The full pane, with the page padding of the board command row.
**Position:** The pane of the shell. The rail is hidden, as on the board.

**Layout:**

```
┌─────────────────────────────────────────────┐
│ Heading band: Portfolios                    │
├─────────────────────────────────────────────┤
│ Row: title, status chip, counts             │
│      outcome                                │
│ Row: ...                                    │
└─────────────────────────────────────────────┘
```

**Behaviour:**

- Each row is one link, with the hit target of section 11.2.
- The heading band reuses `headingBand.tsx` of the board.

### 6.2 Portfolio page

**Dimensions:** The full pane, scrolling in the pane.
**Position:** The pane of the shell.

**Layout:**

```
┌─────────────────────────────────────────────┐
│ Heading band: title, link to the board      │
├─────────────────────────────────────────────┤
│ Outcome                                     │
│ Evidence header and repair steps (degraded) │
│ Headline: counts of slices                  │
│ Score line, hours line                      │
├─────────────────────────────────────────────┤
│ Member table                                │
│   Member head: name, stage, counts          │
│     Epic rows                               │
│ Left members                                │
├─────────────────────────────────────────────┤
│ Drift lines, warnings                       │
│ Programs in no portfolio                    │
└─────────────────────────────────────────────┘
```

**Behaviour:**

- The member head toggles its rows.
- The epic row is one link to the epic page.
- Keyboard: Tab moves through the links and toggles in reading order.

### 6.3 Scoped board

**Dimensions:** The full pane, fitted as the board is.
**Position:** The pane of the shell.

**Layout:** The heading band, the command row, the five columns. The header shows the evidence line and the warning count. The board of ADR-0050 gives the rest.

**Behaviour:**

- The columns are Planned, In progress, Done, Unknown, and Cut, in this order.
- The word map of `contracts.md` places each card. A word that the map does not name sits in In progress.
- The Unknown and Cut columns show when empty, with a stated reason.

### 6.4 Component sources

| Component | Source | Install |
|-----------|--------|---------|
| Heading band, command row, columns, epic card | existing, `shell/board/` | none |
| Chip | existing, `shell/atoms/chips.tsx` | none |
| Panel and table | existing, `shell/atoms/Panel.tsx` and `shell/markdown/table.tsx` | none |
| Top bar link | existing pattern, `KanbanLink` | none |
| Copy button and notice | existing, `shell/board/notice.tsx` | none |

No shadcn or Magic UI component is added.

---

## 7. Error States and Edge Cases

### 7.1 The portfolio file is invalid

**Scenario:** The index holds a portfolio with `status: "invalid"`.

**Handling:** The page and the board show the reason in place of the counts. The list row shows the `invalid` chip. The person fixes the file and rebuilds the index.

### 7.2 The tracker is unreadable

**Scenario:** `evidence.tracker` is `unreadable` or `none`.

**Handling:** The evidence header says so and shows the repair steps. Each slice reads unknown, except the slices that the integration branch names. Each card shows the chip `tracker unreadable`.

### 7.3 The address names an unknown portfolio

**Scenario:** A shared link holds a name that the index no longer holds.

**Handling:** The list or the program board shows, and a notice names the value. The notice clears on any address write, or on Close, which replaces the address.

### 7.4 An old index

**Scenario:** The index has no `entities.portfolio`.

**Handling:** The list shows its empty state. The top bar link is absent.

### 7.5 A status word that the map lacks

**Scenario:** The fold emits a word that the status map does not name.

**Handling:** The epic goes to In progress and its card shows the raw word. A test lists each emitted word, so the gap fails the build first.

### 7.6 The clipboard refuses the write

**Scenario:** The browser blocks the clipboard.

**Handling:** As section 5.7 says.

### 7.7 Cases to check

- No data: the list with no portfolio.
- Partial data: a portfolio with no hours, no score, or no evidence file.
- More data than the layout holds: about 50 slices and eight members. The columns scroll.
- A member with no design: its epic rows show with no link.
- A member that left: it counts nothing and sits under Left.

---

## 8. Accessibility

### 8.1 Keyboard Navigation

Tab follows the reading order: the top bar, the heading band, the command row, then the page links or the columns. Enter opens a link. Space presses a toggle. Escape closes the copy notice. The focus ring is `FOCUS_RING`.

### 8.2 Screen Reader Support

The page has one `h1`, which is the portfolio title, and one `h2` for each member. The list is a `ul`. The member head toggle carries `aria-expanded`. The copy notice is a `role="status"` region. A column head names its count.

### 8.3 Colour Independence

Each state word shows as text, with the shape glyph of the board for Planned, In progress, and Done. Unknown and Cut have no glyph, and their column heads carry the words. Each mark is a text chip.

### 8.4 Focus Management

Focus stays on the control that the person pressed. A press on an epic row moves to a new address, and the shell moves focus to the pane, as it does for the board. The copy notice does not take focus unless it holds a failed prompt.

---

## 9. Responsive Considerations

### 9.1 Desktop (over 1200 px)

The scoped board shows five columns, each at least 176 px wide. At 1280 by 800 the five columns fit, as ADR-0050 requires.

### 9.2 Tablet (768 px to 1200 px)

The board row scrolls sideways inside its own region, as the board does. The page stacks its panels in one column.

### 9.3 Mobile (under 768 px)

The page stacks. The board row scrolls sideways. A control keeps a 44 by 44 px target where the board keeps it.

---

## 10. Animation Specifications

| Animation | Where | Duration | Easing |
|-----------|-------|----------|--------|
| Column enter | The scoped board on first paint | `--motion-panel` | `--ease` |
| Skeleton pulse | The loading state of the list and the board | 2000 ms | ease-in-out |

**Animation principles:** Keep a state change under 300 ms. Reduced motion sets every duration to 0 ms and stops the pulse.

---

## 11. Layering, Hit Targets, and Scroll Ownership

### 11.1 Layering

The scale is the one of `src/index.css`. This design adds no layer.

| Layer | Token | Surfaces | Collision rule |
|-------|-------|----------|----------------|
| Chrome | `--layer-fixed` | Top bar | Yields to any panel or dialog |
| Raised | `--layer-raised` | Column heads | Cards scroll under a head, never over it |
| Panel | `--layer-panel` | The copy notice | Floats over the top right corner of the pane |
| Modal | `--layer-modal` | The Work drawer | Above the page, the board, and the notice |

### 11.2 Hit Targets

| Control | Element that receives the event | Clickable bounds | Ancestor pointer-events |
|---------|--------------------------------|------------------|-------------------------|
| Top bar link | The `a` | The 44 px icon button | The top bar sets `auto` |
| List row | The row's `a`, stretched by `::after` | The whole row | The row sets `auto` |
| Member head toggle | The button | The whole head | The panel sets `auto` |
| Epic row link | The row's `a` | The whole row | The row sets `auto` |
| Board link on the page | The `a` | The link box | The heading band sets `auto` |
| Epic card head link | The head's `a`, stretched over the head only | The head block, not the pips row | The card sets `auto` |
| Mark chip | None. The chip is a label | Not applicable | Not applicable |
| Copy button of a repair command | The button, 32 by 32 px | The button box | The line sets `auto`. The button sits above the row link |
| Hide button | The button, 28 px tall | The button box | The column sets `auto` |
| Unread card | None. The card is a label | Not applicable | Not applicable |

### 11.3 Scroll Ownership

| Region | Owns the wheel and drag | Other surface |
|--------|------------------------|---------------|
| The document | Nothing | The shell fills its host |
| The pane on the page and the list | The pane, vertically | The page grows inside the pane |
| The pane on the scoped board | Nothing. The board fits the pane | The board never grows past the pane |
| Each board column body | The column, vertically | The column head stays still |
| The board row | The row, horizontally, when the pane is narrow | The page never scrolls sideways |
| The member table | Nothing. It grows with the page | The pane scrolls |
| The Work drawer | The drawer | The page or the board behind does not scroll |

The card root and the column head use `overflow: clip`, not `hidden`, so they claim no gesture.

---

## 12. Future Considerations

1. **A link to the page from each program card.** A program that sits in a portfolio could show a tag with a link. It needs a join from a program to its portfolio.
2. **A portfolio stage.** ADR-0055 rejects a stored stage. A later rule may derive one if a real case needs it.
3. **A seventh column for integrated.** It breaks the width of five columns at 1280 by 800. Revisit if the board grows a collapse rule.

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
