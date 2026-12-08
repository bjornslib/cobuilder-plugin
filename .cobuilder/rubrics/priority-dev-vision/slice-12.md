# Rubric: Slice 12 — The orchestrator notifies

Feature: priority-dev-vision
Epic: priority-dev-vision/E6
Slice goal: An ASK or DENY opens one attention item for each action hash, and a notifier sends it at level N0, N1, or N2
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — One item for each action hash [CRITICAL]
**Must be true:** An ASK or DENY opens one attention item with the verdict, rule id, action hash, and reading hash. A second decision with the same action hash opens none.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/durable`. Read `engineer_gets_attention/attention_item.test.ts`.
**Scoring:**
- 1.0 — both tested
- 0.5 — the item only
- 0.0 — no test

### C2 — The notifier sends at a level
**Must be true:** The notifier sends each new item once, at level N0, N1, or N2 from the Reading priority, through a `Notifier` port.
**Evidence to check:**
- Read `engineer_gets_attention/attention_notifier.test.ts` with a fake port.
**Scoring:**
- 1.0 — the send and the level tested
- 0.5 — the send only
- 0.0 — no test

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/, and the evidence file of this slice.

## Out of scope — do not penalise

- Telegram and the web page: E8
