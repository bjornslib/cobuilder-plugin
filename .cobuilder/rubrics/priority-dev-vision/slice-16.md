# Rubric: Slice 16 — The web page

Feature: priority-dev-vision
Epic: priority-dev-vision/E8
Slice goal: The web page from the Gate 2b design shows the conversation and the open attention items, and an answer there reaches the orchestrator
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The page shows the conversation and the items [CRITICAL]
**Must be true:** Open the page in a browser. It shows the conversation with the orchestrator and each open attention item, as the Gate 2b design says, with no console error.
**Evidence to check:**
- Start the host with the fixture store. Open the page with the browser tools, take a snapshot, and read the console messages.
**Scoring:**
- 1.0 — both shown, no console error
- 0.5 — one shown
- 0.0 — the page does not load

### C2 — An answer reaches the orchestrator [CRITICAL]
**Must be true:** An answer typed on the page gives one authenticated input to the orchestrator. A request with no valid token gives none.
**Evidence to check:**
- Type an answer in the browser, then run `waiting_work_report.ts` and read the new input. Read `engineer_channels/web_channel.test.ts`.
**Scoring:**
- 1.0 — both
- 0.5 — the input with no token test
- 0.0 — no input

### C3 — Allow and Deny on an item close the loop [CRITICAL]
**Must be true:** Added on 2026-12-14, after a live run: the engineer typed "pytest", the orchestrator relayed it, the gate said DENY (`needs-human-or-abstain`), and nothing reached the team lead. An ASK or DENY item on the page now has Allow and Deny. Allow is the engineer's press: the host sends the item's steer text to the team lead through `steerTeamLead`. The authorization record names the press (rule id `engineer-press`). The stale-Reading check and the sent-once check still run. Deny sends nothing. Both close the item and tell the orchestrator with one host input. A press with no valid token, an unknown item, or a closed item sends nothing. A stale Reading on Allow sends nothing, and the item says so (spec 7.2).
**Evidence to check:**
- The gateway tests for Allow, Deny, no token, unknown item, a repeat press, and a stale Reading.
- A live press: the team lead's session file holds the steer text after Allow.
**Scoring:**
- 1.0 — all cases tested, and a live Allow reaches the team lead
- 0.5 — the tests pass, but no live press ran
- 0.0 — Allow does not send, or Deny sends

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/engineer_channels/ (the web channel, the gateway, the runnable entry, and `web_page/`), a read of the team leads in priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts, the steer text, reason, number, and time of an attention item in priority-dev/hosts/durable/attention_notification/, a pressed steer path that reuses priority-dev/hosts/durable/steer_delivery/, the test support of these, an export of `SESSION_DIR` and `wrapPriority` in priority-dev/probes/route_choice/route_trial_probe.ts for the runnable entry, and the evidence file of this slice.

## Out of scope — do not penalise

- The uber orchestrator: E9
