# Portfolio: priority.dev

This file holds the order of the programs of priority.dev and the links between
them. It holds no state of its own. Each plan's `00-status.md` and each design's
`goal.json` hold the state. The dates and states below are a copy of 2026-12-27.

![Portfolio map](priority-dev-map.svg)

## Programs

| Program | What you get | Design and plans | State |
|---|---|---|---|
| `openrig-borrowings` | Team leads that survive a restart, grants that you name, items that close, a day report, the own session of a team lead, a done check, team files, web settings | `docs/architecture/designs/openrig-borrowings`, `docs/plans/openrig-borrowings` (7 slices), `docs/plans/openrig-borrowings-phase-2` (15 slices) | Every gate approved. Build handed over |
| `chief-orchestrator` | One chief that starts orchestrators, one inbox, and the CoBuilder skills and agents in priority.dev | `docs/architecture/designs/chief-orchestrator` (ADR-0059, ADR-0060) | Designed. Waits for your approval. No plan yet |

## Build order

| Step | Program | Work | Needs |
|---|---|---|---|
| 1 | `openrig-borrowings` | Plan 1: slices 1, 7, 2, 3, 4, 5, 6 | Nothing |
| 2 | `openrig-borrowings` | Plan 2: slices 1 to 15 | Step 1 |
| 3 | `chief-orchestrator` | C1, the CoBuilder kit | Plan 1 slice 5. It can run beside step 2 |
| 4 | `chief-orchestrator` | C2, child orchestrators | Step 1, and plan 2 slices 1, 14, and 15 |
| 5 | `chief-orchestrator` | C3, one inbox | C2, and plan 2 slices 4, 5, and 6 |
| 6 | `chief-orchestrator` | C5, follow-up | C3, and plan 2 slice 13 |
| 7 | `chief-orchestrator` | C4, read and remind | C3, and plan 2 slice 8 |
| 8 | `chief-orchestrator` | C6, standing rules | C2 and C5 |

## Files that both programs change

Merge one change at a time, and run the tests between them.

| File | Changed by |
|---|---|
| `secret_sharing/team_lead_launch.sh` | Plan 1 slice 5, plan 2 slice 3, C1 |
| `engineer_channels/web_gateway.ts` | Plan 2 slices 1, 4 to 7, 9, 14, and 15, C1, C2, C3 |
| `team_lead_oversight/oversight_host.ts` | Plan 1 slices 2 to 4, plan 2, C1, C2 |

All paths start at `priority-dev/hosts/durable/`.
