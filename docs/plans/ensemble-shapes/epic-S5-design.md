# Epic Technical Solution Design: S5 - Shapes

Feature: ensemble-shapes
Epic ID: ensemble-shapes/S5

**Build order dependency.** Build `chief-orchestrator` epics C1 to C3 before S5.
S5 uses co-orchestrator records, start cards, board targets, and the unified page from C1 to C3.

## Scope and Intent

Each orchestrator chooses the smallest ensemble shape that fits its goal and records both the shape name and the reason.
The web page displays the shape and reason on every ensemble row, and an engineer message changes the shape afterwards without blocking any start behind an approval gate.
Built-in shapes (`solo`, `builder-reviewer`, `fan-out`, `specialists`) run end to end using the launch descriptions and git sync built in S3 and S4.

## Files Touched

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.

| Path | Change | Slice |
|---|---|---|
| `orchestrator_registry/orchestrator_records.ts`, `orchestrator_start/confirm_start.ts` | Add `shape`, `shapeReason`, and `combineLead` to `OrchestratorRecord` | 15 |
| `engineer_channels/web_page_state.ts`, `engineer_channels/web_page/page_view.js` | Expose `shape` and `shapeReason` in `GET /api/state` and render them on each ensemble row | 15 |
| `team_lead_oversight/oversight_tools.ts`, `orchestrator_start/` | Allow an engineer message (`POST /api/answer`) to trigger shape change via orchestrator tool or host update | 15 |
| `team_file/builtin_shapes/` | New: built-in YAML files (`solo.yaml`, `builder-reviewer.yaml`, `fan-out.yaml`, `specialists.yaml`) | 16, 17, 18 |
| `team_lead_oversight/oversight_host.ts`, `stop_delivery/deliver_stop.ts` | Enforce `limits.review_rounds` (default 2) on `builder-reviewer` loops | 16 |
| `priority-dev/agents/co_orchestrator_part.md`, `priority-dev/agents/orchestrator.md` | Instruct orchestrators to start small, name `combine` lead, record `shapeReason`, and obey `review_rounds` | 15 to 18 |
| `docs/plans/ensemble-shapes/live/slice-16-record.md`, `slice-17-record.md` | New: live run records for `builder-reviewer` and `fan-out` | 16, 17 |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | Record shape metadata and built-in shape directory | 15 to 18 |

## Types & Signatures

```ts
// orchestrator_registry/orchestrator_records.ts (extended from C1)
export type EnsembleShapeInfo = {
  shape: string;
  shapeReason: string;
  combineLead?: string;
  reviewRoundsUsed?: number;
  reviewRoundsLimit?: number;
};

// team_lead_oversight/oversight_tools.ts
// Tool: set_ensemble_shape { shape, reason, combineLead? }
export function updateEnsembleShape(
  harness: Harness,
  orchestratorId: string,
  info: EnsembleShapeInfo,
): Promise<void>;
```

**No approval gate on shapes (Slice 15).** An orchestrator starts immediately with its chosen shape and records `shape` and `shapeReason`.
The page displays them on the ensemble row. When the engineer sends a message requesting another shape, the orchestrator calls `set_ensemble_shape` and launches or takes down team leads to match.

**Builder and reviewer loop (Slice 16).** The `builder-reviewer` shape launches a `builder` (`read-write`, `own` workspace) and a `reviewer` on a different model (`read`, fixed commit, no GitHub token).
When the reviewer finds a fault, the orchestrator steers the builder to fix it and starts the next review round on the new commit, stopping after `limits.reviewRounds` (2).

**Fan-out merge (Slice 17).** The `fan-out` shape launches two or more parallel team leads on independent parts (`own` workspace, `pl/<childId>` branches).
The orchestrator names one `combine` team lead (`combineLead`) which receives the behind/branch notices from S4 and merges all parts before running tests.

**Specialists (Slice 18).** The `specialists` shape launches role-named leads (`access: "read"` or `"read-write"` per role) that exchange findings on the board (`board_post`) until the orchestrator synthesizes one answer for the engineer.

## Slice Decomposition

1. **Slice 15** adds ensemble `shape` and `shapeReason` to records and the web page, plus post-start shape changes via engineer messages.
2. **Slice 16** proves `builder-reviewer` in a live run where a second-model reviewer catches a planted fault, the builder fixes it, and rounds stop at 2.
3. **Slice 17** proves `fan-out` in a live run where parallel team leads finish parts and one named lead merges them with passing tests.
4. **Slice 18** proves `specialists` where set-role leads collaborate on the board and the orchestrator gives one synthesized answer.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 15 | `orchestrator_registry/ensemble_shape.test.ts`, `engineer_channels/web_page/shape_row.test.ts` | Immediate start without shape approval, UI renders shape and reason, engineer message updates shape |
| 16 | `team_file/builder_reviewer.test.ts` + `live/slice-16-record.md` | Distinct reviewer model, read-only reviewer, builder fixes planted fault, loop stops at `review_rounds: 2` |
| 17 | `team_file/fan_out.test.ts` + `live/slice-17-record.md` | Parallel leads finish parts, `combineLead` merges branches, tests pass |
| 18 | `team_file/specialists.test.ts` | Role-named leads post on board, orchestrator outputs single synthesized answer |

## Risks & Open Questions

- **Reviewer model availability:** If the second model in `builder-reviewer` fails and Settings fallbacks point to the builder's own model, second-opinion independence weakens unless distinct models are configured.
- **Round counter across restarts:** `reviewRoundsUsed` must persist on `OrchestratorRecord` so a host restart does not reset the 2-round limit.
- **Board noise in `specialists`:** Multiple specialists posting concurrently can trigger repeated orchestrator wakes unless C2 wake batching is in place.
