# Epic Technical Solution Design: C4 - Read and remind

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C4

## Scope and Intent

A to-read list holds what needs no decision. A due date, a snooze, or a reminder
brings an entry back. A decision is never in the read list.

It depends on C3. The day report comes from `openrig-borrowings` slice 18. That
report reads one orchestrator, so slice 13 adds the others.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `chief_inbox/inbox_entries.ts` | The `read` list | 13 |
| `chief_inbox/inbox_marks.ts` | New: read, due, remind, and snooze times | 13, 14 |
| `chief_inbox/inbox_route.ts` | `POST /api/inbox/due` | 13, 14 |
| `chief_inbox/reminder_timer.ts` | New: sends each reminder once | 14 |
| `attention_notification/attention_notifier.ts`, `telegram_delivery/telegram_outbox.ts` | A reminder message | 14 |
| `engineer_channels/web_page/inbox_pane.js`, `page_style.css` | Mark, due, and reminder controls | 13, 14 |

## Types & Signatures

```ts
// chief_inbox/inbox_marks.ts
export type Mark = { readAt?: number; due?: number; remindAt?: number; snoozedUntil?: number; remindedAt?: number };
export type InboxMarks = Record<string, Mark>;   // keyed by entry key
export function setMark(harness: Harness, key: string, change: Partial<Mark>): Promise<void>;

// chief_inbox/reminder_timer.ts
export function sendDueReminders(o: { marks(): Promise<InboxMarks>; send(entry: InboxEntry): Promise<void>; now(): number }): Promise<void>;
```

```
POST /api/inbox/due { key, due?, remindAt?, snoozedUntil?, read? }
```

A `null` value clears a time. Only the web gateway calls `setMark`. No model has
a tool for it.

The read list holds these kinds:

| Kind | Source |
|---|---|
| Message to you | `engineerMessages` of each orchestrator, not an answer to your input |
| Job done | A newest Reading that says done, or a co-orchestrator closed as `done` |
| Day report | A stored report of `openrig-borrowings` slice 18 |

A snooze hides an entry until its time. It never closes an item. The team lead
still waits.

## Slice Decomposition

1. **Slice 13** builds the read list and the read mark.
2. **Slice 14** adds due dates, snoozes, reminders, and the timer. Entries with a
   due date show in the reminders list, the next one first.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 13 | `chief_inbox/inbox_entries.test.ts`, `web_page/inbox_pane.test.ts` | Each kind, a mark, no item with a decision in `read` |
| 14 | `chief_inbox/reminder_timer.test.ts`, `inbox_route.test.ts` | One reminder, also after a restart, and an overdue one at the start |

The tests use a fake clock.

## Risks & Open Questions

- A stopped studio sends no reminder. The host sends an overdue reminder once at
  its next start (question 5).
- The messages of five orchestrators can fill the read list. A mark for all is not
  planned.
- A snooze of an item can hide a team lead that waits. The working list and the
  count in the header still count it.
