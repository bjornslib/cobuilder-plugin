# Rubric: Slice 5 — A studio report measures several orchestrators

Feature: chief-orchestrator
Epic: chief-orchestrator/C1
Slice goal: A record of a live run states the answer time, load, and memory with the chief, five co-orchestrators, and one team lead each. It says what failed.
Test command: `cd priority-dev && npm test`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A live run measures the stated load [CRITICAL]
**Must be true:** One studio ran the chief and five co-orchestrators, with one team lead each, on real models.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-5-record.md`: the command, the commit, the machine, the output, and the times.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — the output shows six orchestrators and five or six leads at once, and no key, token, or secret value is in the record
- 0.5 — a smaller load ran, and the record says why it could not run the full load
- 0.0 — no record, a stand-in model, or a secret value in the record

### C2 — Each figure is stated with its method
**Must be true:** The record states answer time, load, and memory, each with a unit and a method. Else it says why.
**Evidence to check:**
- Find the three figures in the record, and find the command that gave each one.
**Scoring:**
- 1.0 — all three have a value, a unit, and a command, or a stated reason
- 0.5 — one figure has no method or no reason
- 0.0 — two or more figures are missing

### C3 — The record says what failed
**Must be true:** Each fault of the run is listed: a slow answer, a failed start, a kill, or an out-of-memory error. A run with no fault says so.
**Evidence to check:**
- Compare the output in the record with its list of faults.
**Scoring:**
- 1.0 — each error line in the output has an entry in the list
- 0.5 — the list leaves out one fault that the output shows
- 0.0 — the record claims success that its output does not show

### C4 — The probe can run again
**Must be true:** The probe in `priority-dev/probes/orchestrator_load/` runs from one stated command.
**Evidence to check:**
- Read the command from the record. Run its help or its dry form, and run `cd priority-dev && npm test`.
**Scoring:**
- 1.0 — the command exists and runs, and the tests pass
- 0.5 — the probe exists, but the command in the record does not match it
- 0.0 — there is no probe

### C5 — The default number matches the finding
**Must be true:** When the studio did not carry five, the default number drops to the number that it carried.
**Evidence to check:**
- Read the finding. Start a host with no variable, and confirm cards until one is refused.
**Scoring:**
- 1.0 — the refused number follows the finding, or five passed and the default stays five
- 0.5 — the record states a lower number, and only a note asks to change the default
- 0.0 — the record shows that five failed, and the default is silently five

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `priority-dev/probes/orchestrator_load/`, the record, and the default number if it drops. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The limit in the config file and the Settings tab (slice 19)
- Cost figures (slices 20 and 21)
- Any fix of a speed fault that the run finds
