# Rubric: Slice 4 — pi-env tools of a Durable team lead

Feature: priority-dev-vision
Epic: priority-dev-vision/E2
Slice goal: The record shows a Durable team lead run a shell tool and a file edit on the second machine through pi-env, and states what a dropped link does to a running tool. A Lightning sandbox target is a bonus line
Test command: none. This slice ends in a record, and the validator reads it.

## Criteria

### C1 — The record is complete and honest [CRITICAL]
**Must be true:** `spike-record.md` states the second machine, a shell tool result and a file edit on it through pi-env, and the result of a link drop during a running `sleep 60`, each with a quoted output line from the live run, and says what failed as well as what worked.
**Evidence to check:**
- Read `spike-record.md` and check each item for a quoted line.
**Scoring:**
- 1.0 — every item with a quoted line
- 0.5 — an item is stated with no quoted line
- 0.0 — an item is missing, or a claim has no run behind it

### C2 — The bonus target is honest
**Must be true:** The record either shows the same tool run in a Lightning sandbox, or states that the sandbox was not tried and why.
**Evidence to check:**
- Read the sandbox line of the record.
**Scoring:**
- 1.0 — a run or a stated reason
- 0.5 — a vague line
- 0.0 — no line

### C3 — The record keeps secrets out
**Must be true:** No API key, bot token, SSH key, or `.env` value appears in the record or a capture.
**Evidence to check:**
- `grep -inE 'sk-|api[_-]?key|token|bearer|BEGIN .*PRIVATE' <record> <captures>` finds no secret value.
**Scoring:**
- 1.0 — no secret, and the grep is quoted in the attempt file
- 0.5 — —
- 0.0 — a secret appears

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/coding_runs_on_second_machine/, and the evidence file of this slice.

## Out of scope — do not penalise

- The R2a form: slice 5
- Any product code: E4
