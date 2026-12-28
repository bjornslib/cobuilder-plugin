# Rubric: Slice 20 — You set a cost target and see the spend

Feature: chief-orchestrator
Epic: chief-orchestrator/C6
Slice goal: A goal shows its spend, its target, and what the host cannot count.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Only you set a target [CRITICAL]
**Must be true:** `POST /api/cost-target` and the card field need the page token and an amount above 0. No model, post, or tool sets or clears a target.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- web_gateway goal_spend`.
- Post with no token, with 0, with a negative value, with an unknown id, and `null` after a set.
- List the tools of each role.
**Scoring:**
- 1.0 — bad posts change nothing, `null` clears, and no tool exists
- 0.5 — the token holds, but one bad value is accepted or untested
- 0.0 — a model or a tokenless request sets or clears a target

### C2 — The count does not fall when a team lead lowers its figures [CRITICAL]
**Must be true:** Spend is the usage of the orchestrator conversation plus the cost of each lead, with the largest count kept for each lead.
**Evidence to check:**
- Run `cost_target/goal_spend.test.ts`.
- Script a lead cost of 2, then 1, then restart the host. Read the spend each time.
- Add usage to one goal, and read every other goal.
**Scoring:**
- 1.0 — the sum is right, it stays at the higher value after a restart, and goals stay apart
- 0.5 — the sum is right, but the largest count is lost at a restart
- 0.0 — the spend falls, or mixes two goals

### C3 — The page says what it cannot count
**Must be true:** It lists the stop reader, the inspector, and a decider, and shows a source with no price as not counted.
**Evidence to check:**
- Run a goal with a model that has no price, and read the state.
**Scoring:**
- 1.0 — each uncounted source is named, and the unknown price does not read as zero
- 0.5 — the list is fixed text, and the unknown price is not shown
- 0.0 — the page shows the figure as complete

### C4 — A target on the card is kept
**Must be true:** The amount of a start card is saved with the new goal. A card with none has no target.
**Evidence to check:**
- Confirm one card with an amount and one without, and restart the host.
**Scoring:**
- 1.0 — both records are right after the restart
- 0.5 — the amount shows but is not saved
- 0.0 — the field does nothing

### C5 — Each goal row shows spend and target
**Must be true:** A co-orchestrator row, a lead of the chief, and the card show the cost field. A set target says `Not enforced yet`.
**Evidence to check:**
- Serve the real web page from a fake host with scripted spend.
- Browser check with the ChromeDevTools MCP tools: set, clear, and enter a bad amount, then read the console messages.
- Compare the states with `interaction-design.md`, sections 3.2 (CostField) and 3.3.
**Scoring:**
- 1.0 — `No target` first, `$x of $y` and a bar, `Not enforced yet`, and the error text match
- 0.5 — figures show, but a state is wrong
- 0.0 — no spend shows

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `cost_target/`, `engineer_channels/web_gateway.ts`, `engineer_channels/web_page/`, the orchestrator record. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Any stop, block, or item at the target (slice 21)
- The cost figure of a team lead from its adapter (openrig-borrowings slice 26)
