# Rubric: Slice 17 — A working route

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E8
Slice goal: `probe-record.md` names one route, from a live run, by which a child started with PiHarness gives the orchestrator a Reading of its stop. A container child that runs the Pi package is tried first.
Test command: none. The slice is a live probe, and its evidence is a record. Run `ls priority-dev/probes/orchestrator-probe` to see the files.

Evidence files: `priority-dev/probes/orchestrator-probe/probe-record.md` and the raw capture `priority-dev/probes/orchestrator-probe/probe-capture.jsonl` (or `.txt`), both committed. A local log under `reports/logs/` does not count, because Git ignores it.

## Criteria

### C1 — The record names exactly one route [CRITICAL]
**Must be true:** `probe-record.md` has one line that names the chosen route: the container child that runs the Pi package, or the native Pi Durable extension, or another route that the run found. It states in one sentence how a Reading of a child's stop reaches the orchestrator.
**Evidence to check:** read `probe-record.md`. The route line exists, and it names one route, not a list.
**Scoring:** 1.0 — one named route with its hand-off path. 0.5 — a route is named, but the hand-off path is vague. 0.0 — no route, or a "could work" list.

### C2 — The claim comes from a live run, with quoted lines [CRITICAL]
**Must be true:** the record quotes at least three log lines from a real run, in order: the child process start, the child's stop, and the orchestrator receiving a `child.reading` (or its equal) with a Reading. Each quoted line appears in the committed capture file, with its timestamp. A quote that the capture does not hold is false evidence.
**Evidence to check:** `grep -F` each quoted line in `probe-capture.jsonl` (or `.txt`). Check that the received payload holds a Reading with a `status` and `steps`.
**Scoring:** 1.0 — every quote found in the capture, and the Reading is real. 0.5 — the quotes match, but one step of the path has no line. 0.0 — a quote is missing from the capture, or the record has no quotes.

### C3 — The container child was tried first, and the result is stated [CRITICAL]
**Must be true:** the record states the outcome of the container child that runs the Pi package: worked, or failed and why (for example, the child cannot run `priority read`, or cannot reach the Durable Object). The record names this attempt before any other route. If it worked, the record says the stop hook ran `priority read` as a local process in the container.
**Evidence to check:** read the attempt section of `probe-record.md`. For a failure, a quoted error line from the capture.
**Scoring:** 1.0 — the container attempt is stated with its outcome and a quoted line. 0.5 — the outcome is stated with no quoted line. 0.0 — the container child was not tried, or its outcome is missing.

### C4 — The record states what the route means for E10
**Must be true:** the record says which of `child.reading` and `child.question` the route carried (or could not carry), whether the second candidate (native extension, third transcript adapter) is needed, and which `PiHarness` call the live run used to give input back to the child (`submit` with `operationId`, or `harness.signal`), with the versions used (`agents`, Pi Durable).
**Evidence to check:** read the record for the three items, and check that the versions match the capture or the `package.json` of the probe folder.
**Scoring:** 1.0 — all three items. 0.5 — two. 0.0 — one or none.

### C5 — The probe is repeatable and keeps the key out
**Must be true:** the probe folder has the files that a person needs to repeat the run (`package.json`, `index.ts`, and a short run line in the record). No API key, token, or `.env` content appears in the record or the capture.
**Evidence to check:** `ls priority-dev/probes/orchestrator-probe`, then `grep -inE 'sk-|api[_-]?key|token|bearer' probe-record.md probe-capture.*` finds no secret value.
**Scoring:** 1.0 — repeatable and clean. 0.5 — repeatable, but the run line is missing. 0.0 — a secret appears.

## Regression check

`git status` shows no change outside `priority-dev/probes/orchestrator-probe/` and the evidence file under `.cobuilder/rubrics/priority-dev-pi-extension/evidence/`. `uv run --project priority-dev pytest priority-dev/tests -q` and `cd priority-dev && npm test --workspaces` still pass, if the probe folder was added to the workspaces.

## Out of scope

- The orchestrator code: slices 19 and 20 (E10).
- `evaluate` and the policy file: slice 18 (E9).
- The actuator, the authorization record, and the notifiers: slices 19 and 20.
- A deploy of the orchestrator to Cloudflare.
- The host probe of Pi and OMP: slices 3 and 4 (E1).
