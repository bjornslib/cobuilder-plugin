# Rubric: Slice 26 — A team lead runs a skill to its first gate

Feature: chief-orchestrator
Epic: chief-orchestrator/C7
Slice goal: After a studio deploy, a new team lead runs one CoBuilder skill from the agent template. It stops at its gate with an item for you. No other job reads its `uv` cache. With no tracker config, the team lead reads the repo through the `files` adapter.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host && npx vitest run cobuilder_kit && uv run pytest tests/tools -q`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A new team lead runs a skill to its first gate [CRITICAL]
**Must be true:** After a studio deploy, a new lead runs one CoBuilder skill from the agent template. It stops at the gate and waits for you.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-26-record.md`: the commands, the commit, the output, the item, and the times.
- A fresh agent reads the transcript of that run blind. It reports the skill, the gate, and each send after the gate.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real run, one `engineer-question` item at the gate, no model send after it, and no key, token, or secret value
- 0.5 — the skill loads and runs, but stops with no item, or the blind pass is missing
- 0.0 — no record, a stand-in model, a secret value in the record, or a model approves the gate

### C2 — No job reaches the cache of another [CRITICAL]
**Must be true:** Each lead has `<jobsRoot>/<childId>/cache` for `uv`, bound for that lead only.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- team_lead_launch_sandbox`.
- From lead A, write a file in its cache. From lead B, read that path and list the jobs root. Read the `uv` cache variable.
**Scoring:**
- 1.0 — B cannot read it, and `uv` in each lead points at its own cache
- 0.5 — the paths differ, but no test tries the read
- 0.0 — one job reads or writes the cache of another

### C3 — The new binds and tool open nothing else [CRITICAL]
**Must be true:** `uv`, `bd`, and `habit-hooks` are read-only, no new secret or host file is bound, and `read_skill` reads kit skills only.
**Evidence to check:**
- From a sandbox launch, try to write each program and read the vault, `.env`, and the store.
- Call `read_skill` with `..`, an absolute path, and a link that leaves the kit.
**Scoring:**
- 1.0 — each try fails, and a real skill name returns its text
- 0.5 — binds are safe, but one `read_skill` escape is not tested
- 0.0 — a lead or an orchestrator reads a secret or writes a shared program

### C4 — A repo with no tracker config is read through the files adapter
**Must be true:** The skill calls `tracker.py --config` with the kit config outside the repo. A refused write or a failed read makes the lead ask you.
**Evidence to check:**
- Run the kit `tracker.py --config <kit config> list-programs` in a temp repo with plan files and no `.cobuilder/`.
- Run one write there, then `git status --short`. Read the skill text for the refused case.
**Scoring:**
- 1.0 — the read lists the plans, the write exits 2, no file changes, and the skill says to ask and edit no status file
- 0.5 — the read works, but the skill gives no rule for a refused write
- 0.0 — the call fails, writes a config in the repo, or edits a status file

### C5 — The deploy builds and installs the kit
**Must be true:** `deploy.sh` builds the kit and replaces the kit folder in the agent template. It installs the kit by a relative path before the host starts.
**Evidence to check:**
- Run the deploy test with a fake machine (`cd priority-dev && uv run pytest tests/tools -q`).
- Run it twice, with one skill removed before the second run.
**Scoring:**
- 1.0 — the order is right, the removed skill is gone, and `host.sh` passes each `--sandbox-ro`
- 0.5 — the kit installs, but old files stay or no test exists
- 0.0 — the deploy carries no kit

### C6 — New leads get the kit, and orchestrators can read it
**Must be true:** A new lead has the kit in its agent folder. An existing lead keeps its old one. Each orchestrator has `read_skill`.
**Evidence to check:**
- Start one lead before and one after a kit change, and compare. List the tools of each role.
**Scoring:**
- 1.0 — all hold, and `orchestrator.md` names `read_skill`
- 0.5 — new leads get it, but the old lead or a role is wrong
- 0.0 — a new lead has no kit

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `priority-dev/cobuilder_kit/`, `priority-dev/tools/machines/lightning_studio/`, `secret_sharing/team_lead_launch.ts` and `.sh`, `priority-dev/agents/orchestrator.md`, `team_lead_oversight/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The coach extension (slice 27)
- A kit for a second coding harness
- Claude service modes, which say so and stop
