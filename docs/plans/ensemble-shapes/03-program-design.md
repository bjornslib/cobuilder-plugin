# Program Design: ensemble-shapes

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.
Each epic design holds file-level detail.

## Files

| Epic | New | Main changes | Slices |
|---|---|---|---|
| S1 | `provider_recovery/` (`provider_recovery.ts`, `recovery_step.ts`) | `pi_session.ts`, `deliver_stop.ts`, `team_lead_status.ts`, `oversight_host.ts`, `rpc_team_lead_route.ts`, `config_file.ts`, `config_source.ts`, `web_settings.ts`, `settings_pane.js`, `lead_row.js`, `agents/orchestrator.md`, `boundary.yaml` | 1 to 4 |
| S2 | `cost_target/goal_spend.ts`, `cost_target/cost_route.ts`, `cost_target/stop_at_target.ts` | `oversight_host.ts`, `goal_delivery/`, `steer_delivery/`, `board_wake/`, `provider_recovery/`, `team_lead_registry/`, `engineer_channels/` | 5, 6 |
| S3 | `goal_delivery/launch_spec.ts`, `goal_delivery/take_down_tool.ts`, `goal_delivery/goal_repo_grant.ts`, `team_file/shape_file.ts` | `start_team_lead_tool.ts`, `repo_start.ts`, `engineer_grant.ts`, `rpc_team_lead_route.ts`, `oversight_tools.ts` | 7 to 10 |
| S4 | `repo_workspace/git_sync.ts`, `repo_workspace/secret_scan.ts` | `repo_mirror.ts`, `stop_delivery/job_repo.ts`, `stop_delivery/deliver_stop.ts`, `secret_sharing/team_lead_launch.ts`, `agents/team_lead.md` | 11 to 14 |
| S5 | `team_file/builtin_shapes/` | `orchestrator_registry/`, `orchestrator_start/`, `engineer_channels/web_page/`, `agents/orchestrator.md`, `agents/team_lead.md` | 15 to 18 |
| S6 | `team_file/swarm_file.ts`, `orchestrator_start/chief_goal_start.ts` | `orchestrator_start/`, `team_lead_oversight/`, `agents/chief_part.md` | 19 to 21 |

## Types & signatures

Types shared across multiple epics and with `chief-orchestrator`:

```ts
// coding_harness/coding_harness.ts (S1, built)
export type ProviderFailureKind = "rate limit" | "unavailable" | "no credit" | "key refused" | "other";
export type ProviderFailure = { kind: ProviderFailureKind; message: string };

// provider_recovery/recovery_step.ts (S1, built)
export type RecoveryStep = { do: "wait"; ms: number } | { do: "switch"; model: string } | { do: "ask" };

// cost_target/goal_spend.ts (S2, aligned with chief-orchestrator C6)
export type GoalRef = { orchestratorId: string } | { childId: string };
export type Spend = { usd: number; uncounted: string[]; unknownPriceModels: string[] };
export function goalSpend(host: OversightHost, storeFile: string, goal: GoalRef): Promise<Spend>;
export function spendAllowed(host: OversightHost, goal: GoalRef): Promise<boolean>;

// goal_delivery/launch_spec.ts (S3, used by S4, S5, S6, and chief-orchestrator C1)
export type WorkspaceMode = "own" | "shared-one-writer" | "shared-multi-writer";
export type AccessMode = "read-write" | "read";
export type LaunchRole = {
  role: string;
  task: string;
  models?: string[];
  workspace?: WorkspaceMode;
  sharedWith?: string;       // childId or role name when workspace is shared-*
  access?: AccessMode;       // "read" gives fixed commit and no GitHub token
  baseCommit?: string;
};
export type LaunchResult = {
  childId: string;
  name: string;
  address: string;
  role: string;
  workspace: WorkspaceMode;
  access: AccessMode;
  accessLine?: string;
};

// goal_delivery/take_down_tool.ts (S3, used by S4 and C1 slice 6)
export type TakeDownResult = {
  childId: string;
  stopped: boolean;
  closedItems: number[];
  wipSaved: boolean;
  unmerged: { branch: string; aheadBy: number } | null;
};

// team_file/shape_file.ts (S3, used by S5 and S6)
export type ShapeRoleSpec = {
  count: number;
  models: string[];
  workspace: WorkspaceMode;
  access?: AccessMode;
};
export type ShapeSpec = {
  shape: string;
  useWhen: string;
  roles: Record<string, ShapeRoleSpec>;
  combine?: string;
  limits?: { reviewRounds?: number };
};
```

## Call stack

```
// S1: Provider recovery
agent_settled -> deliverStops.stop -> piSession.providerFailure
  -> providerRecovery.failed -> recoveryStep
    -> wait or switch: noteHostRecord (no orchestrator turn) + arm timer
    -> ask: openAsk (question item) + admitHostInput
timer fires -> spendAllowed -> route.restart / switchModel -> route.steer(CONTINUE_TEXT)

// S2: Budget
POST /api/cost-target -> check token & amount -> save cost target -> clear or enforce
any turn / steer / wake / allow / recovery -> spendAllowed
  -> over budget or unpriced tokens: abort orchestrator + stop leads + cancel recovery
     -> openAttention(kind: "cost-target", actions: ["Raise", "Stop"])
POST /api/item (Raise) -> newUsd > spend -> close item -> fixed host input (no grant)

// S3: Launch, take down, shapes, goal repo grant
start_team_lead (JSON LaunchRole or legacy args) -> validate closed schema
  -> goalRepoGrant check (repo allowed once per goal; secret still per lead)
  -> route.start -> save record with role, workspace, access
take_down_team_lead -> saveWip -> abort/stop process -> close lead items -> report unmerged
list_shapes / start_shape -> parse ShapeSpec (refuse repo, secrets, steps) -> launch roles

// S4: Saved and synced work
stop or take_down -> saveWip (detached WIP ref; branch and index untouched)
stop or push trigger -> secretScan(diff/blobs)
  -> secret found: refuse push + openAttention
  -> clean: git push origin HEAD:pl/<childId> (never main/master)
sync check -> count commits ahead on sibling/target branches -> 1-line behind notice to lead

// S5 & S6: Shapes and swarms (after chief-orchestrator C1-C3)
orchestrator starts -> shape + shapeReason saved -> page shows row; engineer message updates
chief starts ensemble inside goal -> approved repos/secrets & spendAllowed -> start directly + notify
  -> else -> chief propose_orchestrator -> start card (chief-orchestrator slice 2)
```

## Key invariants

- **Provider recovery and budget:** Recovery timers never restart or steer a lead whose goal has reached its budget (`spendAllowed` returns `false`).
- **Launch description closedness:** `start_team_lead`, shape YAML files, and swarm YAML files reject unknown fields by name. Shape and swarm YAML files reject `repo`, `secrets`, `Check:`, and workflow steps.
- **Goal-scoped repo vs per-lead secrets:** A repo approved in a goal covers later leads of that same goal, never other goals. Secrets always require approval for each lead.
- **Git safety:** The host never merges branches and never pushes to `main` or the repository default branch. WIP saves never modify the lead's checked-out branch or staging index. A push is blocked and opens an attention item if a vault secret, `.env` secret, or secret pattern appears in unpushed commits.
- **Read-only leads:** A team lead with `access: "read"` gets a fixed-commit clone and no GitHub token.

## Test plan

Base command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`.
All unit and scene tests use fake machines, fake ports, scripted models, and fake clocks with no network access.

| Slices | Proof |
|---|---|
| 1 to 3 | Existing S1 tests (`provider_failure`, `provider_recovery`, `web_gateway_settings`, `settings_pane`) plus quiet-turn, refusal/crash, and `boundary.yaml` checks |
| 4 | Live run on studio (`docs/plans/ensemble-shapes/live/slice-4-record.md`) |
| 5, 6 | `cost_target/*.test.ts`, gateway token and browser checks, recovery-vs-budget stop test |
| 7 to 10 | Launch schema, take-down with SIGKILL and unmerged diff, shape YAML refusal, goal-scoped repo grant tests |
| 11 to 14 | Real local `git` bare-repo tests for WIP preservation, secret-scan block, main-branch guard, behind notice, shared and read-only clones |
| 15 to 21 | Browser checks for shape row, scripted and live runs (`builder-reviewer`, `fan-out`, `specialists`, chief cardless start, swarm YAML, cross-ensemble merge) |

## Least confident decisions

1. **S2 before C1.** S2 builds `GoalRef` and `spendAllowed` before `OrchestratorRecord` exists in C1. Keeping `priority.cost_targets` keyed by `"root"` or `childId` avoids rework when C1 adds co-orchestrators.
2. **Provider error pattern matching.** Failure classification relies on substring regexes over provider error strings. Only NVIDIA 429 was observed live before slice 4; other providers may phrase quota or auth errors differently.
3. **WIP preservation without touching index.** Using temporary `GIT_INDEX_FILE` + `git write-tree` + `git commit-tree` into `refs/priority/wip/<childId>/<n>` captures tracked and untracked dirty work cleanly without running `git stash` or touching `.git/index`, but requires testing against git submodules and large untracked files.
4. **Shared multi-writer coordination.** Multiple leads sharing one work folder can race on `.git/index.lock` if more than one writes git state. Only the designated writer should commit, enforced by prompt and role note, not OS locks.
5. **Secret scan false positives or misses.** Pattern-based secret detection supplements vault and `.env` exact value matching, so novel token formats not in the vault could slip through unless added to patterns.
