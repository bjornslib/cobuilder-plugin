# Rubric: Slice 14 — The orchestrator chooses the work folder

Feature: ensemble-shapes
Epic: ensemble-shapes/S4
Slice goal: Own copy, shared with one writer, or shared with several writers. A reader gets a fixed commit and no GitHub token.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — All three workspace modes wire the right directory and writer policy [CRITICAL]
**Must be true:** `own` (default) gives the lead an isolated clone/worktree on `pl/<childId>`. `shared-one-writer` shares one `workDir` where only the writer commits/pushes and others are read-only. `shared-multi-writer` shares one `workDir` where each lead knows its scope and one designated writer commits.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- workspace_modes`.
- Inspect `stop_delivery/job_repo.ts` and `team_lead_oversight/oversight_host.ts` to confirm `workDir` paths match each mode and `own` remains the default when `workspace` is omitted.
**Scoring:**
- 1.0 — all three modes and default `own` work and pass tests
- 0.5 — `own` and `shared-one-writer` work, `shared-multi-writer` writer note or test is incomplete
- 0.0 — shared modes still create separate clones, or `own` stops being the default

### C2 — Read-only leads get a fixed commit and zero GitHub token [CRITICAL]
**Must be true:** Any lead launched with `access: "read"` (such as a reviewer) receives a clone checked out at a fixed commit (`baseCommit` / `pinnedCommit`) created by the host mirror, and its environment receives NO `GITHUB_TOKEN` (and no write secrets unless explicitly granted).
**Evidence to check:**
- Run `secret_sharing/team_lead_launch_git.test.ts` and `workspace_modes.test.ts`.
- Inspect `launchArgv` / `teamLeadArgv` and `job_repo.ts` for `access: "read"`, verifying `GITHUB_TOKEN` is absent from the lead's launch arguments/env and `HEAD` matches the pinned commit SHA.
**Scoring:**
- 1.0 — fixed commit checked out and `GITHUB_TOKEN` proven absent from read-only lead process environment
- 0.5 — fixed commit works, but `GITHUB_TOKEN` exclusion is not tested in process argv/env
- 0.0 — a read-only lead receives `GITHUB_TOKEN` or tracks moving `main`

### C3 — Sandbox binds stay safe for shared and read-only folders
**Must be true:** A read-only lead in `shared-one-writer` or `access: "read"` cannot leak host secrets and gets the designated work folder only.
**Evidence to check:**
- Inspect `team_lead_sandbox/` and `team_lead_launch.ts` arguments for read-only and shared workspace mounts.
**Scoring:**
- 1.0 — sandbox arguments bind only the intended folder with no host store or mirror access
- 0.5 — works in local mode, sandbox bind test omitted
- 0.0 — shared lead gets access to host `.host` or `reposRoot` mirror

## Regression check

- All `secret_sharing/` and `repo_workspace/` tests pass (excluding Mac-only `bwrap` execution).
- `boundary.yaml` records any new edges.

## Out of scope — do not penalise

- Automatic file-locking between multiple writers in `shared-multi-writer`
- Live `builder-reviewer` loop (slice 16)
