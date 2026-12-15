# Rubric: Slice 2 — The switch on the page

Feature: policy-deciders
Epic: policy-deciders/E1
Slice goal: The page has the switch "Orchestrator answers for me". `POST /api/policy` sets the verdict of `orchestrator-reply`, writes by rename, and logs each flip. A live run shows a reply reach the team lead with the switch on and open an attention item with the switch off
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — `POST /api/policy` changes one rule and needs the token [CRITICAL]
**Must be true:** A request with a valid page token and `{ "answers": true | false }` sets the verdict of the rule `orchestrator-reply` to ALLOW or ASK. Every other rule and every other field stays as it was. The file is written by rename. A request with no valid token gets `401` and changes nothing. A bad body gets `400`. A policy with no `orchestrator-reply` rule gets `409` and changes nothing.
**Evidence to check:**
- Read `web_gateway.test.ts` and `answer_switch.test.ts`. Compare the file before and after a flip.
**Scoring:**
- 1.0 — all five cases tested
- 0.5 — the flip and the token only
- 0.0 — the flip changes another rule, or needs no token

### C2 — Each flip is logged with its time and author [CRITICAL]
**Must be true:** Each flip appends one JSON line to `<policy file>.changes.jsonl` with `time`, `author` `"engineer"`, `answers`, `ruleId`, and `policyHash`. A refused request writes no line. The file the host reads and the log are separate files.
**Evidence to check:**
- Read `policy_change_log.test.ts`, and the log after the live run.
**Scoring:**
- 1.0 — one line for each flip, none for a refusal
- 0.5 — lines written, but a refusal also writes one
- 0.0 — no log

### C3 — A live run follows the switch [CRITICAL]
**Must be true:** On the running web page host with a team lead: with the switch on, an orchestrator reply reaches the team lead, and its authorization record has the rule id `orchestrator-reply`. With the switch off, the same kind of reply opens an attention item and sends nothing.
**Evidence to check:**
- The live run log in the evidence file, with the session file of the team lead, the authorization record, and the item.
**Scoring:**
- 1.0 — both outcomes shown from a live run
- 0.5 — tests only, no live run
- 0.0 — the switch does not change the outcome

### C4 — The page switch follows the interaction note
**Must be true:** The header holds a switch with the accessible name "Orchestrator answers for me" and `role="switch"`. It waits for the response before it changes. It is disabled in the `custom` and `error` states with the reason. A refusal shows "The host refused the change." and keeps the state. No console error.
**Evidence to check:**
- Open the page with the browser tools. Take a snapshot, flip the switch, read the console messages. Read the interaction note in `03-program-design.md`.
**Scoring:**
- 1.0 — all stated behavior and no console error
- 0.5 — the switch works, but a state or the refusal is missing
- 0.0 — no switch

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/policy_source/, priority-dev/hosts/durable/engineer_channels/ (the gateway, the page state, and `web_page/`), the test support of these, and the evidence file of this slice.

## Out of scope — do not penalise

- The decider rule: E2
- A Telegram switch
