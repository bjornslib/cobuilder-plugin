# Rubric: Slice 6 — The decider decides a live steer

Feature: policy-deciders
Epic: policy-deciders/E3
Slice goal: `decider-record.md` shows a live run on the web page host with the reference decider and an Ollama Cloud model: one steer allowed and one steer denied by the decider
Test command: `cd priority-dev && npm test --workspace probes/reference_decider && npm test --workspace hosts/durable`

## Criteria

### C1 — The record comes from a live run [CRITICAL]
**Must be true:** `decider-record.md` quotes the output of a live run: the date, the commit, the machine, the model name, the `timeout_ms` of the rule, and the rule text with no key. It does not describe a run that did not happen.
**Evidence to check:**
- Read the record. Check the quoted commit exists. Check the host log lines that the record quotes against the run log in the evidence file.
**Scoring:**
- 1.0 — all stated and the quotes match the evidence
- 0.5 — a fact is missing
- 0.0 — the output is invented, or the run used a stub model

### C2 — One steer was allowed by the decider [CRITICAL]
**Must be true:** The record shows one steer that the decider allowed: the request, the answer, the latency, the authorization record with `decidedBy`, and the steer text in the session file of the team lead.
**Evidence to check:**
- Read the record. Read the session file or the transcript quote in the evidence file.
**Scoring:**
- 1.0 — the record and the session file both show it
- 0.5 — the record shows it, but no session file proof
- 0.0 — not shown

### C3 — One steer was denied by the decider [CRITICAL]
**Must be true:** The record shows one steer that the decider denied: the request, the answer, the latency, and the attention item with the verdict DENY that names the decider. The session file of the team lead has no such steer.
**Evidence to check:**
- Read the record and the evidence file.
**Scoring:**
- 1.0 — the item shows it, and the session file has no steer
- 0.5 — the item shows it, with no session file check
- 0.0 — not shown, or the steer reached the team lead

### C4 — The record is honest about latency and failures
**Must be true:** The record states the measured latency of each call, whether it was under the timeout, and each call that gave ASK for a failure. If the timeout was too short and the run needed a longer one, the record says so and names the value that it used.
**Evidence to check:**
- Read the latency lines and compare them with the run log.
**Scoring:**
- 1.0 — latencies and failures stated, and they match the log
- 0.5 — latencies stated, failures not
- 0.0 — no latency

### C5 — No secret in the record
**Must be true:** The record, the rule text, and the evidence file hold no key. The rule names `auth_env`, if any, and not its value.
**Evidence to check:**
- Search the record and the evidence for the env var values and for `Bearer`.
**Scoring:**
- 1.0 — none found
- 0.0 — a key found

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/reference_decider/ (the record and `run.md`), and the evidence file of this slice. A fix that the live run shows is needed goes in its own commit and is named in the record.

## Out of scope — do not penalise

- A System One model
- The quality of the model verdicts beyond the two shown
