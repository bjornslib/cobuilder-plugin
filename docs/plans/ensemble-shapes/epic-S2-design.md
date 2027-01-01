# Epic Technical Solution Design: S2 - Budget for a goal

Feature: ensemble-shapes
Epic ID: ensemble-shapes/S2

**Cross-program origin.** Adapted directly from `docs/plans/chief-orchestrator/epic-C6-design.md` (its slices 20 and 21).
Those two slices build here before `chief-orchestrator` C1, and must not be built twice.

## Scope and Intent

An engineer can set an optional dollar budget for a goal and see current spend alongside what the host cannot count.
When spend reaches the budget, or when a budgeted goal incurs tokens on a model with no price, the host stops the goal, cancels any active S1 provider recovery, and opens one `cost-target` item offering Raise or Stop.
A goal with no budget runs without a cap.

Because S2 builds before `chief-orchestrator` C1 introduces co-orchestrators, `GoalRef` supports both `{ orchestratorId }` (root orchestrator goal or later co-orchestrators) and `{ childId }` (a single team lead of the chief).

## Files Touched

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.

| Path | Change | Slice |
|---|---|---|
| `cost_target/goal_spend.ts` | New: sum orchestrator `UsageDoc` and max `stats(childId)` cost per lead; expose `GoalRef`, `Spend`, `goalSpend`, `spendAllowed` | 5 |
| `cost_target/cost_route.ts`, `engineer_channels/web_gateway.ts` | New route `POST /api/cost-target` (`{ orchestratorId?, childId?, usd }`), token-protected | 5 |
| `engineer_channels/web_page_state.ts`, `engineer_channels/web_page/` | Expose `spend`, `budget`, `uncounted`, `unknownPriceModels`, and budget editor on each goal row | 5 |
| `cost_target/stop_at_target.ts` | New: enforce budget, abort turn, call `route.stop(childId)`, open `cost-target` item, handle Raise and Stop | 6 |
| `provider_recovery/provider_recovery.ts` | Ask `spendAllowed` before `failed()` arms a recovery and before `attempt()` restarts or steers | 6 |
| `goal_delivery/`, `steer_delivery/`, `board_wake/`, `engineer_channels/engineer_press.ts`, `team_lead_registry/restart_team_lead_tool.ts`, `stop_delivery/deliver_stop.ts` | Ask `spendAllowed` before starting, steering, reading stops, waking on board, Allow press, or restarting | 6 |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | Add `cost_target/` and its inbound and outbound edges | 5, 6 |

## Types & Signatures

`GoalRef`, `Spend`, and `spendAllowed` are shared in `03-program-design.md`.

```ts
// cost_target/goal_spend.ts
export type GoalRef = { orchestratorId: string } | { childId: string };
export type Spend = { usd: number; uncounted: string[]; unknownPriceModels: string[] };
export function goalSpend(host: OversightHost, storeFile: string, goal: GoalRef): Promise<Spend>;
export function spendAllowed(host: OversightHost, goal: GoalRef): Promise<boolean>;

// cost_target/cost_route.ts
export type CostTargetBody = { orchestratorId?: string; childId?: string; usd: number | null };
export function saveCostTarget(host: OversightHost, storeFile: string, text: string): Promise<{ status: number; body: unknown }>;

// cost_target/stop_at_target.ts
export function enforceGoalBudget(host: OversightHost, goal: GoalRef): Promise<"ok" | "stopped">;
export function handleCostTargetPress(host: OversightHost, itemActionHash: string, decision: "raise" | "stop", newUsd?: number | null): Promise<void>;
```

**Spend calculation.** The host sums the orchestrator conversation `UsageDoc` cost and the `stats(childId)` cost of every team lead belonging to that goal (`openrig-borrowings` slice 26).
The host persists the largest cost seen for each `childId` in `priority.lead_max_cost`, so a team lead cannot lower its reported spend by editing its session file.
`uncounted` always lists the stop reader, the workspace inspector, and any policy decider.
Any source with tokens and no model price is listed in `unknownPriceModels` and is never counted as zero.

**Budget validation.** `POST /api/cost-target` requires the page bearer token and accepts either `usd > 0` or `null` to clear.
No model tool, board post, or team lead input can set or clear a budget.

**Enforcement at budget.** `spendAllowed` returns `false` when `usd >= budget` or when a budgeted goal has `unknownPriceModels.length > 0`.
When `spendAllowed` turns `false`, the host:
1. Aborts the running turn of the orchestrator.
2. Stops every team lead of the goal (`route.stop(childId)` when available, otherwise `close`/`killMarked`) without setting `noRestart` unless Stop is chosen.
3. Cancels active `providerRecovery` timers and skips future `failed()` recovery plans for leads of that goal.
4. Blocks all new starts, steers, stop reads, board wakes, Allow presses, and `restart_team_lead` calls.
5. Opens one `cost-target` item offering Raise and Stop.

Raising above current spend or clearing (`null`) closes the item and submits one fixed host input (`"Your cost target changed. Check each team lead."`, or for a single lead of the chief: `"The cost target of team lead <childId> changed. Check it."`).
That input grants no repo or secret. Raising to an amount at or below current spend keeps the goal stopped.
Pressing Stop closes the goal, sets `noRestart`, and withdraws open items.

## Slice Decomposition

1. **Slice 5** adds goal budgets, spend counting with high-water marks, uncounted source disclosure, and the budget field on the page without enforcing stops yet.
2. **Slice 6** enforces the budget across every execution path including S1 provider recovery, and wires the `cost-target` item with Raise and Stop.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 5 | `cost_target/goal_spend.test.ts`, `engineer_channels/web_gateway.test.ts`, `engineer_channels/web_page/cost_field.test.ts` | Token guard, invalid `usd` rejection, high-water mark survival across restart, uncounted and unknown-price reporting, UI states |
| 6 | `cost_target/stop_at_target.test.ts`, `provider_recovery/provider_recovery.test.ts` | Every path including `provider_recovery` blocked at budget, unpriced tokens stop budgeted goal, Raise <= spend stays stopped, Raise > spend sends fixed host input without grants, Stop sets `noRestart` |

## Risks & Open Questions

- **One-turn overshoot:** The host checks `spendAllowed` between turns, so a running turn can exceed the budget by one turn per active agent.
- **Studio stop loss:** An unexpected studio stop can lose unpersisted orchestrator usage from the active turn. Team lead cost recovers from the session file on restart.
- **Initial session forgery:** A team lead could alter its session file downward before the host reads its first `stats(childId)` figure.
- **Pre-C1 key shape:** `priority.cost_targets` must support `"root"` (pre-C1) and co-orchestrator ids seamlessly once C1 lands.
