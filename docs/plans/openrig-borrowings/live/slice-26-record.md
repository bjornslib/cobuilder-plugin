# Live record: slice 26, Each team lead shows a true state with its age, context, and cost

- Date: 2026-12-30 (all times UTC)
- Commit: 6a69dc44
- Host: WSL2 Linux, Node v22, `web_page_host.ts --team-leads local --sandbox`, port 62850, store and jobs under `/tmp`
- Model: `nvidia/z-ai/glm-5.3-flash` for orchestrator, inspector, stop reader, and team lead. `mistralai/mistral-large-4-1t-a52b` answered 410 (end of life), so this run does not use it.
- One host session served the records of slices 16, 17, 19, 20, 22, 25, and 26. The team leads are `scout` (`team-lead-7d8f6a7e-...`) and `writer` (`team-lead-222162ea-...`).

Verdict: PARTIAL. `working`, `stopped`, and `unknown` appeared. `done`, `lost link`, and the one line never appeared.

| Time | Lead | State from `/api/state` |
| --- | --- | --- |
| 08:09-08:11 | `scout`, first poll | `contextPercent` 5.0, `cost` 0 |
| 08:19:59 | `writer`, first run | `working`, `since` set, `line`, `contextPercent`, and `cost` null |
| 08:24:37 | `writer` | `stopped`, `since` 1798619076707, `contextPercent` 6.3, `cost` 0, reading `reading` |
| 08:25:32 | `writer` | `unknown`, reading `not read` |
| 08:25:52 | `writer` | `working`, `contextPercent` 6.3 |
| 08:26:17 | `writer` | `stopped`, `contextPercent` 7.0 |
| 08:27:22 | `writer` | `unknown`, reading `not read` |

The page at 08:28:41 showed for `scout` "1 need you, unknown, context unknown, cost unknown", and for `writer` "unknown, context 7%, $0.00". Each row used the lead id, not the lead name.

## Failures and findings

- Each reading failed with `priority read exited with 1: read failed: no program file at probes/programs/gepa-armC3s-seeded-budget5-seed7.json`. That file is not in this checkout or this home folder. So no row had a line, `done` could not appear, and a stop turned into `unknown`.
- `lastActivity` stayed stale while a lead worked after a restart. `writer` showed `lastActivity` 1798618782489 and `since` 1798618959583.
- The cost read `0`, because the NVIDIA model entry has no price [INFERENCE].

## Not tested live

- `done` and `lost link`.
