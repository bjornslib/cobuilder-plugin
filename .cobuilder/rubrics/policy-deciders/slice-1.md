# Rubric: Slice 1 — The policy file is the control

Feature: policy-deciders
Epic: policy-deciders/E1
Slice goal: The host reads a policy file that the engineer controls. A hand edit changes the verdict of `orchestrator-reply` with no restart, and a file that does not load gives ASK for each reply
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The host owns its copy of the policy [CRITICAL]
**Must be true:** `web_page_host.ts --policy <file>` reads the file at that path. When the path does not exist, the host copies the core `priority-policy.json` to it once. The core file keeps its bytes, and no code path of the host writes it.
**Evidence to check:**
- Run the host test for a missing path, then compare the core file with `git diff` (empty). Read `policy_source.ts` for each write.
**Scoring:**
- 1.0 — copy made, core file untouched, and no write path to the core file
- 0.5 — copy made, but no test that the core file is untouched
- 0.0 — the host reads only the core file, or it rewrites the core file

### C2 — A hand edit takes effect with no restart [CRITICAL]
**Must be true:** With the verdict of `orchestrator-reply` at ASK, an orchestrator reply opens one attention item. After a hand edit of the file to ALLOW, with the host still running, the next reply reaches the team lead, and its authorization record has the rule id `orchestrator-reply`. An edit back to ASK reverses it.
**Evidence to check:**
- Read the host test with the scripted orchestrator. Run it. Check that the test does not restart the host or build a new policy source between the edits.
**Scoring:**
- 1.0 — both directions tested with one running host
- 0.5 — one direction, or a test that builds a new source between the edits
- 0.0 — no test, or an edit needs a restart

### C3 — A file that does not load fails closed [CRITICAL]
**Must be true:** A file that does not parse, or has an invalid rule, gives a policy with no file rules. Each orchestrator reply then gets ASK, and a DENY rule still denies. The host logs the reason. `GET /api/state` shows `answerSwitch: "error"`. After the file is fixed, the next decision uses it.
**Evidence to check:**
- Read the tests for broken JSON and for an invalid rule. Check that no test expects ALLOW from a broken file.
**Scoring:**
- 1.0 — both broken forms, ASK, the log, the state, and the recovery
- 0.5 — a broken file gives ASK, but the state or the recovery is not tested
- 0.0 — a broken file keeps the old policy, or gives ALLOW

### C4 — The state shows the switch
**Must be true:** `GET /api/state` has `answerSwitch`: `on` for ALLOW or DECIDE, `off` for ASK, `custom` when the rule is absent or has another verdict, and `error` when the file did not load.
**Evidence to check:**
- Read `web_page_state` tests and `answer_switch` tests.
**Scoring:**
- 1.0 — the four values tested
- 0.5 — `on` and `off` only
- 0.0 — the field is absent

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/policy_source/, priority-dev/hosts/durable/steer_gate/steer_gate.ts (the policy argument), priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts (the policy option), priority-dev/hosts/durable/engineer_channels/web_page_state.ts and web_page_host.ts, the test support of these, and the evidence file of this slice.

## Out of scope — do not penalise

- The switch on the page and `POST /api/policy`: slice 2
- The decider rule: E2
