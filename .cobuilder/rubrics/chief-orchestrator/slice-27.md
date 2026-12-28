# Rubric: Slice 27 — The coach advises a team lead

Feature: chief-orchestrator
Epic: chief-orchestrator/C7
Slice goal: After a file write, the team lead reads the habit findings. A write is never blocked.
Test command: `cd priority-dev && npx vitest run cobuilder_kit && npm test`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A write is never blocked or changed [CRITICAL]
**Must be true:** The file lands as written, and the tool result stays a success, also when the coach fails.
**Evidence to check:**
- Run `cd priority-dev && npx vitest run cobuilder_kit`.
- Run the extension with `habit-hooks` missing, with a non-zero exit, with a crash, and with a command that hangs.
- Compare the file bytes and the result status in each case.
**Scoring:**
- 1.0 — the write and its result stand in all four cases, and the lead does not stall
- 0.5 — a missing program is safe, but a hang or crash is not tested
- 0.0 — a write fails, is changed, or waits for ever

### C2 — The lead reads the findings after a write
**Must be true:** After a file write or edit with a smell, the tool result carries the habit findings.
**Evidence to check:**
- Run `extensions/coach.test.ts` with a file that has a known smell, a clean file, and a read call.
- Run the real extension with the real `habit-hooks` on a repo copy.
**Scoring:**
- 1.0 — findings follow the smell only, and a read gets none
- 0.5 — the test uses a fake program only
- 0.0 — no finding reaches the lead

### C3 — The coach adds no access
**Must be true:** It runs inside the team lead sandbox with the programs that the host binds, and changes no repo file.
**Evidence to check:**
- After a coach run in a sandbox, run `git status --short` in the job work folder.
**Scoring:**
- 1.0 — only the files of the lead changed, and no tracker hook runs
- 0.5 — the coach leaves cache files in the work folder
- 0.0 — the coach needs a new bind or runs outside the sandbox

### C4 — The build carries the coach
**Must be true:** The kit holds the extension under `extensions/`, and the manifest lists it.
**Evidence to check:**
- Run `node priority-dev/cobuilder_kit/build_kit.mjs` and read the kit and manifest.
**Scoring:**
- 1.0 — both hold, and the built kit loads it
- 0.5 — the file is there but not listed
- 0.0 — the kit has no coach

### C5 — The live run shows it [CRITICAL]
**Must be true:** A real Pi team lead on the studio writes a file with a smell. The lead reads the finding, and the write stands.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-27-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `priority-dev/cobuilder_kit/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The tracker hooks of the plugins
- A gate that blocks a write on a finding
