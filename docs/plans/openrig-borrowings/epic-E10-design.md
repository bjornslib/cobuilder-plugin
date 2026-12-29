# Epic Technical Solution Design: E10, lead thread follow-ups

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E10

## Scope and Intent

Close what slices 1 to 3 found and left open. The lead thread keeps older history,
shows what did not reach a lead, and no fault of the thread holds a later steer.

Out of scope: the page time under load (slice 4), and a stop that a killed host
never delivered (slice 14).

## Files Touched

Paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/`.

| Path | Change | Slice |
|---|---|---|
| `conversation_view/conversation_entries.ts`, `conversation_view/lead_thread_entries.ts` | A lead from before the lead threads keeps its earlier entries, also after its first new steer or stop | 32 |
| `steer_delivery/steer_team_lead_tool.ts`, `conversation_view/lead_thread_entries.ts` | A steer that was not sent shows so | 32 |
| `priority-dev/agents/team_lead.md` | No part of a peer's change before the answer | 32 |
| `lead_threads/lead_threads.ts` | A post that never ends holds no later steer | 33 |
| `stop_delivery/unread_stop.ts`, `stop_delivery/deliver_stop.ts` | An unread or unposted stop has a thread entry | 33 |
| `steer_delivery/`, `steer_gate/` | An unknown name opens no item that Allow cannot clear | 33 |
| `waiting_lead/waiting_state.ts` | The orchestrator learns once that a restart cut off a reading | 33 |

## Types & Signatures

No new public type is fixed here. A thread entry of kind `message` gains
`state: "not sent"` while its steer has not reached the lead. A sent one has no `state`. The names come from `DDD-VOCABULARY.md`.

## Slice Decomposition

1. **Slice 32** covers what the page shows: older history, unsent steers, and the
   lead prompt.
2. **Slice 33** covers faults: a hung post, a stop with no entry, an unknown name,
   and a reading that a restart cut off. It needs slice 32.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 32 | `conversation_view/lead_thread_view.test.ts`, the blind runs of slice 2 | Old entries stay, an unsent steer says so, 10 runs change nothing |
| 33 | `lead_threads/stop_post_fault.test.ts`, `stop_delivery/unreadable_stop.test.ts`, `steer_delivery/steer_by_name.test.ts` | A hung post, a killed host, an unknown name, a restart during a reading |

## Risks & Open Questions

- Posts of one thread keep their order because each waits for the one before. A
  steer that no longer waits can appear above a stop that is still being written.
