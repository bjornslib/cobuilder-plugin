# Epic Technical Solution Design: S3 - Launch and take down

Feature: ensemble-shapes
Epic ID: ensemble-shapes/S3

## Scope and Intent

One launch description drives the `start_team_lead` tool, the host API, and shape YAML files.
The orchestrator can pass role, task, ordered fallback models, workspace mode, and access mode in a single call, while old `{ task, name, repo }` calls continue to work.
A matching `take_down_team_lead` tool stops a team lead cleanly, triggers WIP saving, closes its open items, reports unmerged work, and keeps its session so it can restart later.
Shape YAML files let the orchestrator list and start shapes by name while refusing any file that names a repo, a secret, or workflow steps.
Approving a repo once counts for every team lead of the same goal, while secrets remain per-lead.

## Files Touched

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.

| Path | Change | Slice |
|---|---|---|
| `goal_delivery/launch_spec.ts` | New: closed schema validation and normalization for `LaunchRole` and legacy arguments | 7 |
| `goal_delivery/start_team_lead_tool.ts`, `team_lead_oversight/oversight_tools.ts`, `team_lead_oversight/oversight_host.ts` | Accept unified launch description, validate models and unknown fields, store `role`, `workspace`, `access` | 7 |
| `goal_delivery/take_down_tool.ts`, `stop_delivery/team_lead_route.ts`, `stop_delivery/rpc_team_lead_route.ts` | New `take_down_team_lead` tool and `route.stop(childId)` (`endProcesses` + `killMarked` while preserving session) | 8 |
| `attention_notification/closed_item.ts`, `team_lead_registry/team_lead_records.ts` | Close open attention items of a taken-down lead; record `stoppedAt` without setting `noRestart` | 8 |
| `team_file/shape_file.ts` | New: parse and list shape YAML files (`use_when`, `roles`, `combine`, `limits`); refuse `repo`, `secrets`, `steps`, unknown fields | 9 |
| `goal_delivery/goal_repo_grant.ts`, `goal_delivery/repo_start.ts`, `secret_sharing/engineer_grant.ts` | Persist approved repos per goal (`priority.goal_repo_grants`) so later leads of that goal inherit repo access without a press | 10 |
| `priority-dev/agents/orchestrator.md` | Document unified `start_team_lead`, `take_down_team_lead`, and shape files | 7, 8, 9 |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | Record new modules and edges | 7 to 10 |

## Types & Signatures

```ts
// goal_delivery/launch_spec.ts
export type WorkspaceMode = "own" | "shared-one-writer" | "shared-multi-writer";
export type AccessMode = "read-write" | "read";
export type LaunchRole = {
  role: string;
  task: string;
  models?: string[];
  workspace?: WorkspaceMode;
  sharedWith?: string;
  access?: AccessMode;
  repo?: string;
};
export function parseLaunchInput(raw: unknown): LaunchRole;

// goal_delivery/take_down_tool.ts
export type TakeDownResult = {
  childId: string;
  stopped: boolean;
  closedItems: number[];
  wipSaved: boolean;
  unmerged: { branch: string; aheadBy: number } | null;
};
export function takeDownTeamLead(host: OversightHost, childId: string): Promise<TakeDownResult>;

// team_file/shape_file.ts
export type ShapeFile = {
  shape: string;
  useWhen: string;
  roles: Record<string, { count: number; models: string[]; workspace: WorkspaceMode; access?: AccessMode }>;
  combine?: string;
  limits?: { reviewRounds?: number };
};
export function parseShapeYaml(text: string): ShapeFile;
export function listShapeFiles(dir: string): Promise<{ name: string; shape: string; useWhen: string }[]>;

// goal_delivery/goal_repo_grant.ts
export function goalHasRepoGrant(harness: Harness, goalId: string, repoKey: string): Promise<boolean>;
export function recordGoalRepoGrant(tx: Transaction, goalId: string, repoKey: string): Promise<void>;
```

**Closed launch validation (Slice 7).** `parseLaunchInput` rejects any unknown property by name (for example `"Unknown field: priorityMode"`).
Legacy `{ task, name?, repo? }` maps to `{ role: name ?? "lead", task, repo, workspace: "own", access: "read-write" }`.
When `models` is provided, the first valid model starts the lead and the remaining list acts as per-lead fallbacks ahead of global Settings fallbacks.

**Clean take down (Slice 8).** `route.stop(childId)` terminates the RPC process and marked children cleanly (`endProcesses` + `killMarked`) without deleting the session file or setting `noRestart`.
Before killing the process, the host triggers the WIP save hook (implemented in S4 slice 11; safe no-op when no repo workdir exists) and reports commits ahead of the default branch as `unmerged`.
Every open attention item for `childId` is closed via `closed_item.ts` with reason `"taken down"`.

**Shape YAML rules (Slice 9).** Shape files hold `shape`, `use_when`, `roles`, optional `combine`, and optional `limits`.
Any file containing `repo`, `repos`, `secret`, `secrets`, `steps`, `Check:`, or unknown fields is refused with the field name and line number.

**Goal-scoped repo grant (Slice 10).** Once the engineer approves a repo in a goal (by starting message or Allow press), `priority.goal_repo_grants` records `{ goalId, repoKey }`.
Subsequent `start_team_lead` calls in the same goal inherit that repo and its mapped `repo_access` secrets without a second press.
Explicit `secret:NAME` values outside `repo_access` still require engineer approval per team lead.
A different goal never sees grants from another goal.

## Slice Decomposition

1. **Slice 7** unifies `start_team_lead` around `LaunchRole` with strict unknown-field refusal and backward-compatible legacy arguments.
2. **Slice 8** adds `take_down_team_lead` and `route.stop(childId)` with item closure, unmerged branch report, and session preservation for restart.
3. **Slice 9** adds shape YAML parsing, directory listing, and shape launch with overrides while refusing repos, secrets, and steps.
4. **Slice 10** scopes repo approval to the goal while keeping per-lead approval for standalone secrets.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 7 | `goal_delivery/launch_spec.test.ts`, `goal_delivery/start_team_lead_tool.test.ts` | Legacy and unified payloads, unknown field refusal naming the field, per-role `models` and `access` recorded |
| 8 | `goal_delivery/take_down_tool.test.ts`, `stop_delivery/rpc_team_lead_route.test.ts` | Running turn aborted, marked processes killed, open items closed, unmerged branch count reported, `restart_team_lead` resumes same session |
| 9 | `team_file/shape_file.test.ts`, `team_lead_oversight/oversight_host_shapes.test.ts` | Shape list and start with overrides, refusal of `repo`, `secrets`, `steps`, and unknown keys |
| 10 | `goal_delivery/goal_repo_grant.test.ts`, `secret_sharing/engineer_grant.test.ts` | Second lead in same goal gets repo without press, secret still asks per lead, separate goal still asks for repo |

## Risks & Open Questions

- **Unmerged detection before S4:** Until S4 slice 11 adds full WIP snapshots, `take_down_team_lead` checks `git rev-list --count <base>..HEAD` on the lead's clone when a repo exists, and reports `null` for non-repo leads.
- **Misled orchestrator with goal repo grant:** Once a repo is approved for a goal, any team lead the orchestrator starts in that goal receives that repo clone and its mapped `repo_access` secrets. This is an accepted trade-off from `ADR-0067`.
- **Per-lead models vs global fallbacks:** S1 `provider_recovery` must prefer `record.models` when present before falling back to `Settings.teamLeadFallbacks`.
