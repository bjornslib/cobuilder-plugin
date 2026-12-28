# Rubric: Slice 9 — The inspector reads only the job folder

Feature: openrig-borrowings
Epic: openrig-borrowings/E2
Slice goal: A team lead that rewrites its session header changes nothing that the inspector reads. With team leads over ssh, the host refuses to start with no sandbox.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The sandbox tests need Linux and `bwrap`.

## Criteria

### C1 — A rewritten header changes no bind [CRITICAL]
**Must be true:** The team lead sets the header folder to `/`, the vault, the store folder, or another job. The inspector still runs only in `<jobsRoot>/<childId>/work`.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- workspace_inspection`
- The test rewrites the header for each of the four targets and reads the inspector argv.
**Scoring:**
- 1.0 — all four targets have no effect, tested
- 0.5 — fewer targets are tried
- 0.0 — the header moves the inspector

### C2 — A link in the work folder gives no file of the host [CRITICAL]
**Must be true:** A team lead puts links to `.env`, the vault, the store, and another job in its work folder. The inspector reads none of them.
**Evidence to check:**
- A test with real `bwrap` runs the inspector launch with a program that prints each link. Each target holds a marker.
**Scoring:**
- 1.0 — no marker is printed, proven with real `bwrap`
- 0.5 — proven from the argv only
- 0.0 — a marker is printed

### C3 — No host over ssh starts with no sandbox [CRITICAL]
**Must be true:** `--team-leads ssh:<name>` with no `--sandbox` exits with an error that names the reason. No team lead starts. `local` with no sandbox still fails.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- web_page_host_sandbox`
- Run `node web_page_host.ts --store <scratch file> --team-leads ssh:none` from `engineer_channels/`. Read the exit code.
**Scoring:**
- 1.0 — both cases fail with the reason
- 0.5 — it fails with no useful reason
- 0.0 — the host starts

### C4 — No file of the team lead names a folder
**Must be true:** The coding harness adapter has no member that reads a folder from a session file. A team lead with no known work folder gives a stated failure, and no other folder.
**Evidence to check:**
- `grep -rn "workFolder(header" priority-dev/hosts/durable` prints nothing.
- Run the `harness_contract` and inspection tool tests. A real file in the work folder is still answered.
**Scoring:**
- 1.0 — removed, and the inspector still works
- 0.5 — the member stays unused
- 0.0 — a header still gives a folder, or the inspector fails for a good job

### C5 — The live run shows it
**Must be true:** On the studio, a real team lead rewrites its header, and the inspector still reads its job folder. A start over ssh with no sandbox fails.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-9-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-9-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass, also `coding_harness/no_harness_facts.test.ts`.
- A new edge is in `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- Files outside this scope stay unchanged, apart from tests and test support: `workspace_inspection/`, `stop_delivery/`, `coding_harness/`, `team_lead_oversight/`, `engineer_channels/web_page_host.ts`.

## Out of scope — do not penalise

- The safe read of a session file (slice 10)
- The page socket and the open command (board slice 38)
- The network reach of a team lead
