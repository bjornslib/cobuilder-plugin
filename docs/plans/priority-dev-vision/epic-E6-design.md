# Epic Technical Solution Design: E6 — Orchestrator

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E6

## Scope and Intent

The orchestrator weighs the D1 proposal in each Reading and decides. It
steers through the gated tool or lets the gate open an attention item. A
notifier sends each item at its level. The authorization record holds
`followsD1`, so the run log shows how often the orchestrator followed D1.

## Files Touched

- `priority-dev/hosts/durable/orchestrator_judgement/`
  - `orchestrator_instructions.md`
  - `d1_proposal_view.ts`
  - `d1_proposal_view.test.ts`
  - `decision_run_log.ts`
  - `decision_run_log.test.ts`
  - `fixtures/stops/`
- `priority-dev/hosts/durable/attention_notification/`
  - `attention_item.ts`
  - `attention_item.test.ts`
  - `attention_level.ts`
  - `attention_notifier.ts`
  - `attention_notifier.test.ts`

## Types & Signatures

```ts
interface AttentionItem { childId: string; level: "N0" | "N1" | "N2"; verdict: "ASK" | "DENY";
  ruleId: string; actionHash: string; readingHash: string }
openAttention(d: GateDecision, childId: string, deps: { harness: Harness; state(): OrchestratorState }): Promise<AttentionItem | null>;   // null when the action hash has an item (slice 12: deps added)
closeAttention(harness: Harness, actionHash: string): Promise<void>;   // slice 12
attentionOnBlocked(deps: { harness; state(); notifier: Notifier }): SteerDeps["onBlocked"];   // slice 12: the steer tool's onBlocked seam
interface Notifier { send(item: AttentionItem): Promise<void> }
runLog(): { closedByOrchestrator: number; sentToEngineer: number; followedD1: number }
```

Store contract, fixed by slice 3 (2026-12-12): each attention item is a session-scope Durable document of kind `priority.attention_item`, keyed by `actionHash`. Closing an item retires the document. The waiting-work report lists every attention document that is not retired.

Level rule, slice 12 reading (2026-12-13, for the engineer to confirm): `schemas.md` section 7 maps attention classes 0, 1, and 2/3 to N0, N1, and N2. The slice reads the newest Reading's priority as the class: P1 gives N0, P2 gives N1, P3 gives N2, and no priority or no Reading gives N2. Open: a failed send leaves the item open, and a repeat of its action hash opens nothing, so no retry sends it again. A later slice adds a re-send of open items.

## Slice Decomposition

1. Slice 12, The orchestrator notifies. Needs slice 9.
2. Slice 13, The orchestrator answers. Needs slices 11 and 12.

## Test Plan

- Slice 12: one item for each action hash, one send, and the level from the Reading priority.
- Slice 13: a replay of the fixed stops counts the closed stops, the sent stops, and `followsD1`.

## Risks & Open Questions

- The level rule (N0 to N2) comes from ADR-0053. The engineer may change it after E8.
- Open decision (2026-12-15): no rule of the policy allows a `reply`. `steerGate` builds a `reply` for each steer that is not an unchanged D1 `continue` step, and `evaluate` gives ASK at best and DENY when the Reading needs a person (`needs-human-or-abstain`). The orchestrator answer score never reaches the gate. So a steer that the orchestrator writes itself always needs a press, even after the score passes 0.60, and slice 13 can close a stop only through a D1 `continue` step whose `score_holds` is true. An orchestrator that answers on its own needs a new ALLOW rule for `reply`, for example one gated on a recorded answer score of at least 0.60. The rule changes the core policy that the Pi and Claude Code hosts share, and it amends ADR-0053. The engineer decides whether and when to add it.
