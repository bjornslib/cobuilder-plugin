# Epic Technical Solution Design: S6 - Swarms

Feature: ensemble-shapes
Epic ID: ensemble-shapes/S6

**Build order dependency.** Build `chief-orchestrator` epics C1 to C3 before S6.
S6 builds on C1 co-orchestrators and start cards, C2 cross-orchestrator board posts, and C3 unified inbox and notifications.

## Scope and Intent

Inside a goal given by the engineer, the chief starts and stops co-orchestrator ensembles without showing a start card whenever the start uses only approved repos and secrets and stays within budget, notifying the engineer each time.
Any start outside the goal, naming an unapproved repo or secret, or lacking budget falls back to the start card flow of `chief-orchestrator` slice 2.
Swarm YAML files describe multiple ensembles in one file so the chief can list and launch a swarm by name.
Ensembles message each other across boards and one named team lead merges cross-ensemble code before the chief delivers one result.

## Files Touched

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.

| Path | Change | Slice |
|---|---|---|
| `orchestrator_start/chief_goal_start.ts` | New: cardless start and stop authorization inside an approved engineer goal | 19 |
| `orchestrator_start/propose_tool.ts`, `orchestrator_start/stop_orchestrator.ts` | Allow cardless start inside goal when repos/secrets are approved and `spendAllowed` is true; notify engineer; otherwise emit start card | 19 |
| `team_file/swarm_file.ts` | New: parse and list swarm YAML files (`ensembles` map with shape, roles, combine); refuse `repo`, `secrets`, `steps`, unknown fields | 20 |
| `team_lead_oversight/oversight_tools.ts`, `priority-dev/agents/chief_part.md` | Add `list_swarms` / `start_swarm` for the chief; instruct chief on cardless starts, cross-ensemble messaging, and naming a merge lead | 19, 20, 21 |
| `docs/plans/ensemble-shapes/live/slice-21-record.md` | New: live run record combining two ensembles | 21 |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | Record `chief_goal_start.ts` and `swarm_file.ts` edges | 19, 20 |

## Types & Signatures

```ts
// orchestrator_start/chief_goal_start.ts
export type ChiefGoalStartCheck =
  | { mode: "direct"; approvedRepo?: string; approvedSecrets: string[] }
  | { mode: "card-required"; reason: string };

export function canChiefStartDirectly(o: {
  goalId: string;
  repo?: string;
  secrets: string[];
  approvedGoalRepos: ReadonlySet<string>;
  approvedGoalSecrets: ReadonlySet<string>;
  withinBudget: boolean;
}): ChiefGoalStartCheck;

// team_file/swarm_file.ts
export type SwarmEnsembleSpec = {
  shape: string;
  goal: string;
  combine?: string;
  roles?: ShapeFile["roles"];
};
export type SwarmFile = {
  swarm: string;
  useWhen: string;
  ensembles: Record<string, SwarmEnsembleSpec>;
  combineAcross?: string;
};
export function parseSwarmYaml(text: string): SwarmFile;
```

**Cardless start inside a goal (Slice 19).** When the chief calls `start_ensemble` (or `propose_orchestrator`) inside an active engineer goal:
1. Check `spendAllowed(host, goal)` (S2).
2. Check that any requested `repo` is in `priority.goal_repo_grants` for that goal (S3 slice 10) and in `priority.yaml` `repos` (`openrig-borrowings` slice 18).
3. Check that every requested secret was already approved for that goal (secrets never auto-grant across new leads without engineer approval).
If all checks pass, the host creates the co-orchestrator conversation directly, records `startedBy: { kind: "chief-goal", goalId }`, and sends an engineer notification (to-read entry and Telegram notice).
If any check fails, the host falls back to saving a start card (`chief-orchestrator` slice 2) and waits for `/confirm` or web confirmation.

**Swarm YAML schema (Slice 20).** A swarm YAML file names `swarm`, `use_when`, `ensembles` (each referencing a shape name or inline role overrides), and optional `combine_across` (naming the ensemble or lead responsible for merging across ensembles).
Like shape files, any swarm YAML holding `repo`, `repos`, `secret`, `secrets`, `steps`, `Check:`, or unknown fields is refused with field name and line number.

**Cross-ensemble merge (Slice 21).** Two ensembles communicate via `board_post` (`chief-orchestrator` slice 8).
The chief (or the orchestrator named in `combine_across`) assigns one team lead to pull both branches (`pl/<leadA>`, `pl/<leadB>`), merge them, run tests, and push its own branch.
The host never merges.

## Slice Decomposition

1. **Slice 19** implements cardless chief start and stop inside an approved engineer goal with budget and grant checks, falling back to the C1 start card when unapproved.
2. **Slice 20** implements swarm YAML parsing, listing, and multi-ensemble launch by name.
3. **Slice 21** proves two ensembles messaging each other, merging through one named team lead, and returning one combined chief result in a live run.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 19 | `orchestrator_start/chief_goal_start.test.ts` | Approved repo + within budget starts without card and notifies engineer; unapproved repo, new secret, outside-goal start, or over-budget shows C1 start card |
| 20 | `team_file/swarm_file.test.ts` | Multi-ensemble YAML launches all ensembles with shapes; refuses `repo`, `secrets`, `steps`, unknown fields |
| 21 | `orchestrator_start/swarm_combine.test.ts` + `live/slice-21-record.md` | Cross-ensemble board posts, named lead merges two ensemble branches, chief synthesizes one final response |

## Risks & Open Questions

- **Unintended cost fan-out:** Cardless ensemble starts can multiply token spend quickly; `spendAllowed` must run before every ensemble start and inside every turn.
- **Secret boundary on cardless starts:** Even inside a goal, a newly named secret must trigger a start card or grant item rather than auto-granting, matching ADR-0067.
- **Cross-ensemble race on merge:** If the combining team lead starts merging before the second ensemble finishes pushing to `pl/<childId>`, S4 behind-notices must alert the combining lead of the new commit.
