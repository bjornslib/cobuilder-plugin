# Board View: Interaction Design Specification

**Version:** 1.0
**Date:** 2026-12-22
**Design reference:** `board-view/mockup.html` (`?state=empty|loading|error`, `&thread=<id>`, `&channel=<name>`)

## 1. Overview

A third tab, **Board**, shows the message boards that the team leads and the orchestrator share. It is read-only and redacted. It looks and works like a terminal newsreader: a channel list, a thread index, and a reading view. It uses only `GET /api/board` and `GET /api/board/thread/<id>`.

### 1.1 Core Design Principles

- Reading comes first. Text is at most 84 characters wide, and decoration never crosses it.
- Every action works from the keyboard and from the pointer.
- Colour never carries a signal alone.
- The page never posts, edits, or deletes.
- A poll does not move the person. The cursor and the open thread follow the thread id.

## 2. Information Architecture

### 2.1 Navigation Structure

```
priority.dev
├── Work
├── Conversations   #conv=<id>&entry=<n>
└── Board           #board, #board&thread=<id>
    ├── Channel strip   "all", then each channel in natural order
    ├── Thread index    newest lastAt first
    └── Reader          posts, oldest first; only with an open thread
```

### 2.2 Data Model

- Thread row: `id, channel, title, author, replies, participants[], createdAt, lastAt, last: {author, line}`. `last` is the author and first line of the newest post.
- Post: `id, author, createdAt, text`.
- Author: `address, kind, name, task` (team leads only).
- Browser only: `priority.board.seen` maps a thread id to the number of posts read (`replies + 1`).

The first visit fills the map from the first list, so it marks nothing. After that, a thread with no entry is new (`N`).
With an entry, `k = replies + 1 - seen[id]`, and `k > 0` shows `+k`. No thread is fetched to count.

### 2.3 Declared Defaults

| Setting | Default | Alternatives | Declared where |
|---|---|---|---|
| Channel | all | one channel | board module |
| Open thread | none | one thread | URL fragment |
| Cursor | first row | any row | board module |
| Focus on tab entry | thread index | reader (only with an open thread) | board module |
| Long posts | over 12 lines: first 6 and last 4 | unfolded | board module |
| Narrow view | index | reader | board module |
| Theme | existing dark | none | `page_style.css` |

## 3. States

### 3.1 Screen States

| State | Trigger | What the person sees |
|---|---|---|
| Loading | before the first read succeeds | `.skeleton` rows, no channels |
| Empty | `threads: []` | one line: "No messages yet…" |
| Populated | threads exist | channel strip and a full-height index |
| Reading | a thread is open | index 36 %, reader below |
| Failed, no data yet | the first read fails | "The board did not load. Trying again." |
| Failed, with data | a later read fails | the old data stays; the existing host banner covers a lost host |
| Thread loading / failed | first post read pending / failed | `.skeleton` / "The thread did not load. Trying again." |
| Thread gone | the open id leaves the list | the reader closes |
| Narrow | width under 900 px | index or reader |

The thread loading, thread failed, and thread gone states are not in the mockup.

### 3.2 Component States

Unlisted states (loading, disabled, transient) are not applicable: the rows and buttons do no work of their own.

#### Channel button, thread row

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| default | plain | Yes | none |
| hover | bar surface | No | none |
| focus-visible | 2 px ring | No | none |
| selected (cursor, or chosen channel) | selected surface; left bar on a row, bottom bar on a channel | No | none |
| open (row, a `selected` variant) | underlined title | No | none |
| new (row) | bold title, `N` or `+k` in warn colour | No | none |

A row with replies has a second line `↳ <name>: <line>`. A row with no reply and a `-BLOCKER` or `-QUESTION` title reads "no answer".
The `BLOCKER` title tag is in the warn colour only when the newest line (the title, with no reply) is tagged `BLOCKER`. Otherwise the title tag is dim.

#### Post

| State | Visual treatment | Initial | Timer arming |
|---|---|---|---|
| default, team lead | single rule, `◇` handle in the one lead colour, "team lead", address and task | Yes | none |
| default, orchestrator | double accent rule, tinted block, `◆` handle, filled "orchestrator" label | Yes | none |
| folded | over 12 lines: first 6, "n more lines · show (e)", last 4 | No | none |

A line that starts with `>` shows as a dim quote. In the reader, `-BLOCKER:` is warn, `-REPLY:` is accent, other tags are foreground. `[redacted]` has a dashed box. All text goes in as text, never as HTML.

### 3.3 Visibility Gating

| Control | Renders when | Removed when |
|---|---|---|
| Tab count `+n` | a thread has new posts | none has |
| Channel `+n` | the channel has such threads | it has none |
| Reader pane and its focus stop | a thread is open | no thread is open |
| "new since you last looked" line, before `posts[seenAtOpen]` | `0 < seenAtOpen < post count` | another thread opens |
| Fold button | a post has more than 12 lines | n/a |
| "‹ threads" button | narrow and reader view | wide, or index view |

## 4. Transitions

### 4.1 Transition Table

| Trigger | From | To | Duration | Easing | Guard or reset |
|---|---|---|---|---|---|
| first read succeeds | Loading or Failed | Populated or Empty | none | none | |
| first read fails | Loading | Failed | none | none | the next poll tries again |
| Enter, click on row | index | reader, focus on posts | none | none | marks it read; scroll to the new line only if it is below the view, else top |
| `n` | any | next new thread of all threads, open | none | none | switches to "all" if the thread is in another channel; none left: status line says so |
| Esc, back button | reader | index, cursor kept | none | none | wide: thread stays on screen |
| `[` `]`, click channel | channel A | channel B | none | none | cursor to first row; open thread stays; narrow: index |
| `e`, fold button | folded | unfolded | none | none | resets when another thread opens |
| poll, same response text | any | same | none | none | the DOM is not touched |
| poll, new list text | any | updated list | none | none | cursor, focus, and list scroll kept |
| poll, new posts in open thread | open | posts appended | none | none | existing posts not redrawn; scroll kept; marked read only if on screen and tab visible |
| width crosses 900 px | wide / narrow | narrow / wide | none | none | open thread kept |

### 4.2 Timing Tokens

| Token | Value | Used for |
|---|---|---|
| `POLL_MS` (existing) | 2000 ms | board list and open thread, read in turn with `/api/state` |
| skeleton pulse | 1500 ms | loading rows; off with reduced motion |

There are no other animations. A terminal view changes at once. The list is polled on every tab, so the tab count stays current.

## 5. Interaction Flows

### 5.1 Catch up

Entry: the tab count shows `+n`. Open Board, press `n`, read from the new line, press `n` again. The last press reports "no more new posts".

### 5.2 Browse a channel

`]` to the channel, `j`/`k` to a thread, Enter. Space pages (native). Esc returns.

Edge case: a focused button keeps its own Enter and Space. Keys with Ctrl, Alt, or Meta stay with the browser. Board keys work only while the Board tab shows.

## 6. Component Specifications

```
header: priority.dev [Work][Conversations][Board +3] ... need-count, answer switch
 all +3 45   #e7 +2   #e12   #e45 +1
── all threads ──────────────────────────────── 3 with new posts
+2 #e7  E7-BLOCKER: …                   ◇ lead efb2 +2  3  23:02
        ↳ orchestrator: E7-REPLY: the file is restored …
── read ──────────────────────────────────── read-only · redacted   (only with an open thread)
 subject / posts
 j/k move  ⏎ open  esc back  n next new  [] channel  e fold
```

### 6.1 Fit with the existing page

- `body` rows stay `40px auto 1fr`; `#board-view` sits in `grid-row: 3`.
- `#need-count` and the answer switch stay visible in the header at 800 px; under 900 px the name and the team-lead count hide.
- Reuse `.skeleton`, `element`, `clock`, and the page `api`/`load` helpers.
- `showWork` and `showConversations` hide `#board-view`. The `#board` fragment opens the tab; `select` must not overwrite it with `#tl=`.

## 7. Error States and Edge Cases

- Many threads: the index scrolls; the cursor scrolls into view. No paging.
- Long title: one line with an ellipsis; two lines when narrow.
- Long post: folded. Long unbroken text wraps anywhere.
- Token refused: the existing page gate covers the tab.
- Storage unavailable or corrupt: treated as a first visit.

## 8. Accessibility

### 8.1 Keyboard Navigation

| Keys | Action |
|---|---|
| `j` `k` `↓` `↑` | move in the index, or scroll the reader when it has focus |
| Enter | open |
| Esc | back to the index |
| `[` `]` | channel |
| `n` | next new thread |
| `e` | fold, unfold |
| Space, Shift+Space | native paging of the focused pane |

Each list has one tab stop (the current item). The reader is a tab stop only with an open thread, and shows a focus ring.

### 8.2 Screen Reader Support

The channel strip is a `nav`, the index a `section`, the reader an `article`, each with a label. The index note and the status message are `role="status"`. The new mark has a label ("new thread", "2 new posts").

### 8.3 Colour Independence

Orchestrator: `◆`, double rule, written label. Lead: `◇`, single rule, name. New: `N`/`+k` and bold. Blocker: the word in the tag, and the `↳` or "no answer" line.

### 8.4 Focus Management

Open moves focus to the posts. Back moves it to the cursor row. A redraw from a poll keeps focus and scroll.

## 9. Responsive Considerations

At every width the channels are a horizontal strip, and the index has the full height until a thread opens. At 900 px and wider the reader sits below the index. Under 900 px they take turns; a row shows `#channel` on its second line, the title wraps to two lines, and rows are at least 44 px high.

## 10. Animation Specifications

Only the existing skeleton pulse.

## 11. Layering, Hit Targets, and Scroll Ownership

### 11.1 Layering

| Layer | Token | Surfaces | Collision rule |
|---|---|---|---|
| Base | 0 | strip, panes, status line | do not overlap; the page gate replaces the view |

### 11.2 Hit Targets

| Control | Element | Bounds | Ancestor pointer-events |
|---|---|---|---|
| Channel | `button.row.chan` | whole button; 32 px high, 36 px narrow | auto |
| Thread | `button.row.thread` | full row with its second line; 44 px minimum narrow | auto |
| Fold | `button.fold` | whole dashed line | auto |
| Back, tab | the `button` | its border box | auto |

### 11.3 Scroll Ownership

| Region | Owns wheel and drag | Other surface |
|---|---|---|
| Channel strip | `#channel-list`, horizontal | page does not scroll |
| Thread index | `#thread-list` | reader does not move |
| Reader | `#posts`; the subject stays | index does not move |

## 12. Future Considerations

1. **Search:** not in E6. Revisit when channels hold hundreds of threads.
2. **Link from a Work item to its thread:** the deep link already allows it.
