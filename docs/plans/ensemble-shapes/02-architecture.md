# Architecture: ensemble-shapes

Grounded in `01-product.md`, `04-slices.md`, `ADR-0067`, `docs/plans/chief-orchestrator/epic-C6-design.md`, and the Durable host code.
All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.

## The base

Step 1 (epics S1 to S4) starts from `openrig-borrowings` on branch `design/openrig-borrowings`.
`openrig-borrowings` slice 7 must pass before step 2 (`chief-orchestrator` C1 to C3).
Step 3 (epics S5 and S6) starts after `chief-orchestrator` C1 to C3.

| Base capability | Source | How `ensemble-shapes` uses it |
|---|---|---|
| Config file, model check, repo list | `openrig-borrowings` E4 | Adds `team_lead_fallbacks` (S1) |
| Lead figures (`percent`, `window`, `cost`) | `openrig-borrowings` slice 26 | Sums goal spend in S2 |
| Grant rule and held start | `openrig-borrowings` E1 | Extends repo approval across one goal (S3) |
| Repo mirror, job clones, sandbox launch | `openrig-borrowings` E2 | Adds WIP save, guarded push, shared and read-only folders (S4) |
| Process mark, `endProcesses`, `killMarked` | `openrig-borrowings` slice 13 | Takes down a team lead on demand (S3) |
| Co-orchestrators, start card, board targets, one page | `chief-orchestrator` C1 to C3 | Hosts shaped ensembles and multi-ensemble swarms (S5, S6) |

## Fit

| Module | Role at base | Change | Epic |
|---|---|---|---|
| `provider_recovery/` (new, built) | None | Retry waits, model fallback switch, persistent recovery state | S1 |
| `coding_harness/`, `stop_delivery/` | Session reading and RPC route | Provider failure classification, quiet recovery stop, `stop(childId)` take-down | S1, S3 |
| `host_config/` | Models and repo list | Adds `team_lead_fallbacks` list and validation | S1 |
| `cost_target/` (new, from C6) | None | Goal spend tracking, budget API, stop at budget | S2 |
| `goal_delivery/` | `start_team_lead` and held start | Unified launch spec, goal-scoped repo grant, take-down tool | S3 |
| `team_file/` | Team file parser and cards | Shape YAML files (S3) and swarm YAML files (S6) | S3, S6 |
| `repo_workspace/` | Mirror and single clone | Non-destructive WIP save, secret-checked push, behind check, folder modes | S4 |
| `secret_sharing/` | Per-lead launch and redaction | Read-only launch with no GitHub token, secret scan before push | S3, S4 |
| `team_lead_oversight/` | Oversight host and tools | Wires recovery, budget check, launch, take-down, git sync, shapes, and chief starts | S1 to S6 |
| `orchestrator_start/` (`chief-orchestrator` C1) | Start card and restore | Ensemble shape metadata, cardless chief start inside a goal | S5, S6 |
| `engineer_channels/` | Web page and gateways | Fallbacks tab, goal spend and budget, shape and reason row, `cost-target` item | S1, S2, S5 |
| `priority-dev/agents/` | Orchestrator and team lead prompts | Provider failure rule, shape selection, git merge rules | S1, S4, S5 |

## Boundary edges

The context record is `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
Epic S1 added `provider_recovery/` without updating `boundary.yaml`. That update belongs to S1 closure.
Every later epic that adds a module or edge must update `boundary.yaml` in the same slice.

| Module or edge | From | To | Epic |
|---|---|---|---|
| `provider_recovery/` | `stop_delivery/deliver_stop.ts`, `team_lead_oversight/oversight_host.ts` | `provider_recovery/provider_recovery.ts` | S1 |
| `cost_target/` | `goal_delivery/`, `steer_delivery/`, `board_wake/`, `provider_recovery/`, `team_lead_registry/`, `engineer_channels/` | `cost_target/stop_at_target.ts`, `cost_target/goal_spend.ts` | S2 |
| `shape_file/` or `team_file/` | `team_lead_oversight/oversight_tools.ts` | `team_file/shape_file.ts` | S3 |
| `repo_workspace/` git sync | `stop_delivery/`, `goal_delivery/` | `repo_workspace/git_sync.ts` | S4 |
| `swarm_file/` | `orchestrator_start/`, `team_lead_oversight/` | `team_file/swarm_file.ts` | S6 |

No edge imports `plugins/`, `priority-dev/src`, `hosts/pi`, or `hosts/claude-code`.
No code is copied from `ekip` (Apache-2.0).

## Endpoints

Each route needs the page bearer token.

| Route | Purpose | Epic |
|---|---|---|
| `GET /api/state` | Adds `settings.teamLeadFallbacks`, `teamLeads[].status = "provider failed"`, goal spend and budget, and orchestrator `shape` and `shapeReason` | S1, S2, S5 |
| `POST /api/settings` | Validates and saves `teamLeadFallbacks` to `priority.yaml` | S1 |
| `POST /api/cost-target` (new) | Sets or clears budget (`{ orchestratorId?, childId?, usd }`) | S2 |
| `POST /api/item` | Handles `cost-target` item actions (`raise`, `stop`) and `grant` item actions | S2, S3 |
| `POST /api/answer` | Allows the engineer to change an ensemble shape by message | S5 |
| `POST /api/start-card` (`chief-orchestrator` C1) | Used when the chief starts an ensemble outside goal permissions or budget | S6 |

## Data

| Document or file | Purpose | Writer | Epic |
|---|---|---|---|
| `priority.provider_recoveries` | Active retry wait, tried models, and next model per lead | Host | S1 |
| `priority.yaml` | Holds `models.team_lead_fallbacks` | Web gateway and engineer | S1 |
| `priority.cost_targets` and `priority.lead_max_cost` | Goal budget and largest seen cost per lead (read by C1 `OrchestratorRecord` later) | Host and web gateway | S2 |
| `priority.goal_repo_grants` | Approved repos per goal so subsequent leads inherit repo access | Host | S3 |
| `priority.team_lead_records` | Adds `role`, `workspaceMode`, `accessMode`, `stoppedAt`, `noRestart`, `baseCommit`, `pinnedCommit` | Host | S3, S4 |
| `refs/priority/wip/<childId>/<n>` (or host bundle) | Saved uncommitted work outside the lead's working branch and index | Host | S4 |
| `priority.orchestrators` (`chief-orchestrator` C1) | Adds `shape`, `shapeReason`, and `combineLead` | Host | S5, S6 |
| `<shapesDir>/*.yaml` | Role definitions for shapes and swarms (no secrets, no repos, no steps) | Engineer or repo | S3, S6 |

## Flow

1. **Provider recovery (S1).** At a stop, `piSession.providerFailure` inspects the last turn.
   Transient errors (`rate limit`, `unavailable`) trigger `provider_recovery` waits of 1, 2, and 5 minutes.
   Account or persistent errors (`no credit`, `key refused`, `other`) skip waits and try the next eligible fallback model from Settings.
   While recovery runs, `deliver_stop` posts to the lead thread and admits a quiet host record without waking the orchestrator.
   When no model remains, the host opens one `question` item (`cannot go on`).
2. **Budget enforcement (S2).** Before any start, steer, stop-read, board wake, Allow press, `restart_team_lead`, or provider recovery attempt, `spendAllowed` checks current spend against the goal budget.
   When spend reaches the budget, or when a budgeted goal has tokens with no model price, the host aborts turns, stops leads, disables recovery, and opens one `cost-target` item with Raise and Stop.
3. **Launch and take down (S3).** One JSON launch description serves `start_team_lead`, shape YAML files, and swarm YAML files.
   A take-down saves WIP, stops the turn and process, closes open items of the lead, reports unmerged branches or commits, and keeps the session for later restart.
   One repo approval inside a goal covers every team lead of that goal. Secrets still require per-lead approval.
4. **Saved and synced work (S4).** At every stop and before take-down, the host commits or snapshots dirty files into an isolated WIP ref without changing the lead's branch or index.
   The host scans new commits against vault values, `.env` values, and secret patterns before pushing to `pl/<childId>`, and never pushes to `main`.
   When a branch falls behind target branches, the host delivers a one-line notice so the team lead merges it.
   The orchestrator selects `own`, `shared-one-writer`, `shared-multi-writer`, or read-only fixed-commit workspaces (with no GitHub token).
5. **Shapes and swarms (S5, S6).** After `chief-orchestrator` C1 to C3, each ensemble displays its shape and reason, runs `builder-reviewer`, `fan-out`, or `specialists`, and the chief starts or stops ensembles inside a goal using approved repos and secrets within budget without a start card.

## External

| System | Role | Verification state |
|---|---|---|
| Pi (`pi --mode rpc`, `--list-models`) | Team lead runtime and model catalog | Tested with fake machine in S1; live check pending in slice 4 |
| Git and GitHub remotes | Mirror, clones, `pl/<childId>` push, WIP refs | Local git tested in `openrig-borrowings`; push and sync planned in S4 |
| `bwrap` and `/proc` | Team lead filesystem isolation and process cleanup | Linux only; skipped or failing on macOS |
| Durable 1.8.0 and Board 0.13.0 | Persistence, conversation abort, lead threads, inter-ensemble messages | Tested in host suite |

## New glossary terms

Add `Launch description`, `Shape file`, `Swarm file`, `Goal budget`, and `Work folder mode` to `DDD-VOCABULARY.md` when their slices build.
