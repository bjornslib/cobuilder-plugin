# Rubric: Slice 4 — The gate asks the decider

Feature: policy-deciders
Epic: policy-deciders/E2
Slice goal: The steer tool asks the decider for a `decider` field with a fake decider. ALLOW sends the steer, DENY opens an item, and every failure gives ASK and sends nothing. The records name the decider
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — A failure never allows [CRITICAL]
**Must be true:** A timeout, a network error, a status that is not 2xx, a body that is not JSON, an unknown verdict, a `verdict` of a wrong type, and an `auth_env` that names an unset variable each give ASK. Nothing is sent, no authorization record is written, and one attention item opens. An unset `auth_env` makes no HTTP call.
**Evidence to check:**
- Read `decider_call.test.ts`, `decider_answer.test.ts`, and the steer tool test for each failure. Run the tests.
**Scoring:**
- 1.0 — each failure tested through the steer tool, with nothing sent
- 0.5 — each failure tested in `askDecider` only
- 0.0 — any failure gives ALLOW or sends a steer

### C2 — The answers map to the verdicts [CRITICAL]
**Must be true:** `{ "verdict": "ALLOW" }` sends the steer once. `{ "verdict": "DENY" }` opens an attention item with the verdict DENY. `{ "verdict": "ASK" }` opens an item with the verdict ASK. `{ "allow_probability": p }` gives ALLOW at or above `allow_at`, DENY under `deny_at` when the rule has one, and ASK between. A body with both keys uses `verdict`.
**Evidence to check:**
- Read the tests with boundary values of `allow_at` and `deny_at`.
**Scoring:**
- 1.0 — each form and each boundary tested
- 0.5 — the verdict form only
- 0.0 — a probability under `allow_at` sends a steer

### C3 — The records name the decider [CRITICAL]
**Must be true:** The authorization record of an allowed steer has `decidedBy` with the URL, the answer, the detail, and the latency in ms. The attention item of an ASK or a DENY from a decider names the decider, its answer, and its latency in its reason. The URL has no query string and no credentials.
**Evidence to check:**
- Read the record and item tests. Check the URL in a test that gives the rule a URL with a query string and a user.
**Scoring:**
- 1.0 — the record, the item, and the URL cleaning tested
- 0.5 — the record or the item only
- 0.0 — no decider named

### C4 — No secret leaves the environment [CRITICAL]
**Must be true:** The decider key is read from the env var that `auth_env` names, and it goes only in the `Authorization: Bearer` header. It appears in no file, record, item, outcome, or log line. A test sets a known key and searches the written records and the log for it.
**Evidence to check:**
- Read the secret test. Run `grep -rn "auth_env\|Bearer" priority-dev/hosts/durable --include=*.ts` and read each non-test hit.
**Scoring:**
- 1.0 — the header carries the key, and the search finds it nowhere else
- 0.5 — the key is not stored, but no test searches for it
- 0.0 — a key is in a file, a record, or a log

### C5 — The earlier checks still run
**Must be true:** A DENY rule wins before any call: the fake decider gets no request. A stale Reading after a slow decider sends nothing. A press of the engineer calls no decider.
**Evidence to check:**
- Read the tests that count the requests of the fake decider.
**Scoring:**
- 1.0 — the three tested
- 0.5 — two tested
- 0.0 — a DENY rule still calls the decider

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/decider_call/, priority-dev/hosts/durable/steer_delivery/ (the tool and the record), priority-dev/hosts/durable/steer_gate/steer_gate.ts, priority-dev/hosts/durable/attention_notification/attention_item.ts, priority-dev/hosts/durable/test_support/fake_decider.ts, and the evidence file of this slice. `priority-dev/core/` has no change.

## Out of scope — do not penalise

- The reference decider: E3
- A System One model
