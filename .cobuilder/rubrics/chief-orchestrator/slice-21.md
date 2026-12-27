# Rubric: Slice 21 — A goal stops at its cost target

Feature: chief-orchestrator
Epic: chief-orchestrator/C6
Slice goal: At the target, its turns and team leads stop, nothing starts them again, and one item offers Raise or Stop. A goal with no target runs on.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — The goal stops at its target, and no other goal does [CRITICAL]
**Must be true:** At the target, its running turn aborts, its leads stop, and one `cost-target` item offers Raise and Stop. A goal with no target runs on.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- stop_at_target`.
- Script spend that reaches the target of one co-orchestrator, then of one lead of the chief.
- Check processes, items, and a second goal with no target.
**Scoring:**
- 1.0 — the stated goal stops fully, one item opens, a lead target stops that lead only, and the others run
- 0.5 — the stop works, but the turn abort or the single-lead case is not tested
- 0.0 — the goal keeps spending, or another goal stops

### C2 — Nothing starts a stopped goal again [CRITICAL]
**Must be true:** No start, steer, stop read, board wake, follow-up, Allow press, `restart_team_lead`, host restart, or message of yours runs it.
**Evidence to check:**
- Try each path at the target, and count model calls and route starts.
- Send your message to it, and read the refusal.
**Scoring:**
- 1.0 — each path does nothing, and your message is refused with the reason
- 0.5 — one path is not tested
- 0.0 — any path spends again

### C3 — A count with no price stops the goal [CRITICAL]
**Must be true:** When a goal with a target has tokens and no price, it stops and says why.
**Evidence to check:**
- Run a goal with a target on a model with no price.
**Scoring:**
- 1.0 — it stops, and the item states the cause
- 0.5 — it stops with no cause
- 0.0 — it runs on

### C4 — Raise, clear, or Stop ends the wait
**Must be true:** After a raise above the spend, or a clear, one fixed host input goes. It grants nothing. Stop ends the goal for good.
**Evidence to check:**
- Press Raise, then start a lead with a card secret in that turn. In a second run, press Stop.
- Raise to an amount under the spend. Read the input text against the two texts of the epic design C6.
- Press Stop on the item of a lead of the chief.
**Scoring:**
- 1.0 — one input with the stated text, a low raise stays stopped, and Stop ends the goal or that lead alone with `noRestart`
- 0.5 — resume works, but the grant or low raise case is not tested
- 0.0 — you cannot resume or stop it

### C5 — The page shows the stop
**Must be true:** The row says `stopped at cost target`, and the entry offers Raise and Stop.
**Evidence to check:**
- Serve the real web page from a fake host with a goal at its target.
- Browser check with the ChromeDevTools MCP tools: press Raise, enter an amount, and read the console messages.
**Scoring:**
- 1.0 — the words, the error colour, the amount field, and the end of `Not enforced yet` match
- 0.5 — the item works, but the row state is missing
- 0.0 — the page shows nothing

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `cost_target/`, `goal_delivery/`, `steer_delivery/`, `board_wake/`, `engineer_channels/`, `team_lead_registry/`, `stuck_follow_up/`, the stop handler, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- An exact stop at the amount, because a goal can pass it by one turn
- Rules that stop a goal (slice 23)
