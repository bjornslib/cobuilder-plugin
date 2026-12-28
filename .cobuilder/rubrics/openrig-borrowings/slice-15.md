# Rubric: Slice 15 — Job files survive a machine restart

Feature: openrig-borrowings
Epic: openrig-borrowings/E3
Slice goal: Temporary files of each team lead sit on disk in its job folder and survive a studio stop. Each team lead sees only its own. Session files and work folders do this already.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The sandbox tests need Linux and `bwrap`.

## Criteria

### C1 — Each team lead sees only its own temporary files [CRITICAL]
**Must be true:** Team lead A writes a file at `/tmp`. Team lead B cannot see it at `/tmp` or in the jobs root. A team lead cannot replace its `/tmp` with a link.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- team_lead_launch_sandbox`
- The test runs the real launch script and tries each act from inside.
**Scoring:**
- 1.0 — all acts fail with real `bwrap`
- 0.5 — proven from the argv only
- 0.0 — one team lead reads another

### C2 — The files are on disk and come back
**Must be true:** A file that the team lead writes at `/tmp` is at `<jobsRoot>/<childId>/tmp`. A killed and new launch of the same team lead sees it. A job made before this slice gets the folder.
**Evidence to check:**
- Run the launch test: write, kill, launch again, read.
**Scoring:**
- 1.0 — all three hold
- 0.5 — the old job case is missing
- 0.0 — the file is gone

### C3 — The inspector and git sandboxes keep a memory `/tmp`
**Must be true:** A file that an inspector or a git command writes at `/tmp` reaches no job folder.
**Evidence to check:**
- Run the sandbox argv tests for both launch modes.
**Scoring:**
- 1.0 — both keep the memory folder
- 0.5 — one mode is not tested
- 0.0 — a job folder is bound there

### C4 — The host warns of a path under `/tmp`
**Must be true:** A `--store` or `--jobs-root` under `/tmp` gives a warning at start. Another path gives none.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- web_page_host`
**Scoring:**
- 1.0 — both flags warn and a good path does not
- 0.5 — one flag warns
- 0.0 — no warning

## Regression check

- All tests that passed before this slice still pass.
- Files outside this scope stay unchanged, apart from tests and test support: `secret_sharing/team_lead_launch.sh`, `secret_sharing/team_lead_launch.ts`, `engineer_channels/web_page_host.ts`.

## Out of scope — do not penalise

- The proof with a real studio stop (slice 16)
- Removal of `node_modules` by a studio stop
- Stale lock files in the job `tmp` folder, and cleanup of old job folders
