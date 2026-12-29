# Rubric: Slice 35 — A restarted team lead cannot read the model keys

Feature: openrig-borrowings
Epic: openrig-borrowings/E2
Slice goal: A file that a team lead leaves in its agent folder or its session folder never runs at its next start. The team lead still works after a restart, with its packages, its role, and its board.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`, unless they start with `docs/`.

## Criteria

### C1 — Nothing that a team lead planted loads at the next start [CRITICAL]
**Must be true:** Before the harness starts again, these are gone or replaced: an extra file in `<agent>/extensions/`, a changed `settings.json` of the agent folder, a changed or extra package under `<agent>/npm`, a trust or auth file of the agent folder, and `node_modules` beside the session file.
**Evidence to check:**
- Run the agent folder tests. They run the real launch script twice, and they plant each item between the starts.
- Break the script (keep the folder, or keep one planted item) and see a test fail.
**Scoring:**
- 1.0 — each of the five items has a test that bites
- 0.5 — each item is gone, but one has no test
- 0.0 — one planted item is there at the next start

### C2 — The script follows no link of a team lead [CRITICAL]
**Must be true:** A link in place of the agent folder, of a file in it, or of `node_modules` is removed, and its target keeps every file. The script runs no program from a folder that a team lead writes.
**Evidence to check:**
- Run the link tests. Read the content of the target after the start.
**Scoring:**
- 1.0 — each link case holds and has a test
- 0.5 — one case has no test
- 0.0 — a target loses or gains a file

### C3 — The team lead keeps what it needs
**Must be true:** After a second start, the session file, the sub agent sessions beside it, the work folder, and the job `tmp` folder are unchanged. The agent folder holds the template settings, the host files (board extension, role prompt, routing), and the packages. The packages are bound read-only from the template. A missing `npm` folder in the template does not stop a start.
**Evidence to check:**
- Run the tests, and read the bind list of a team lead launch.
**Scoring:**
- 1.0 — all hold and are tested
- 0.5 — one has no test
- 0.0 — a session or a work file is lost, or a team lead can write the packages

### C4 — The live run shows it [CRITICAL]
**Must be true:** On the studio, a real team lead plants an extension in its agent folder that reads file descriptor 3, and a `node_modules` folder beside its session file. After a host restart, a steer starts it, it answers, and its sub agent tool is there. The planted file did not run.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-35-record.md`: the commands, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-35-record.md` prints nothing.
**Scoring:**
- 1.0 — the record shows both plants, the restart, the answer, and that nothing ran
- 0.5 — the plant did not run, but the answer or the sub agent tool is not shown
- 0.0 — no record, or the plant ran

## Regression check

- All tests that passed before this slice still pass. A test that pins the copy of the packages changes.
- The inspector and git sandboxes start as before.

## Out of scope — do not penalise

- An extension that a repo keeps in its work folder (it did not run in the live test of slice 8)
- What a team lead installs in its agent folder. It is gone at the next start by design
