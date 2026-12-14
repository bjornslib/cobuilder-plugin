# Architecture: Portfolio status

Grounded in ADR-0055, `docs/architecture/designs/portfolio-status/contracts.md`, and `intent.json`. No code of this feature exists yet, so each name below is a prediction.

## Fit

| Module | Role in this feature |
|---|---|
| `shared/tracker_port/cli_operations.py` and `beads_lookup.py` | The beads doctor details gain the keys `store` and `store_reason`. No port method and no contract test changes. A missing `store` key reads as ok. |
| `shared/tracker_port/reader.py` | `snapshot()` already returns an error and an empty read for an unreadable store. The fold reads it as it is. |
| `shared/build_index.py` | Writes the index when the tracker is unreadable. Adds the entity kind `portfolio` and writes `joins.epic_status` for each counted epic. Stays the only writer of the index. |
| `shared/verify_bundle.py` | Accepts a design with `stage: null` and `stage_source: "unread"`. |
| `shared/portfolio.py` and five sibling modules (new) | Read and check the portfolio file, read the plan structure of a member, match evidence, apply the state rules, and roll up the counts. |
| `shared/portfolio_report.py` (new) | The command line. It prints the report and holds the subcommands `evidence` and `integration`. |
| `shared/pull-request-refresh.md` and `shared/portfolio-report.md` | Procedures for a session. Step 5 closes an epic only when every slice of it reads closed or skipped. |
| `plugins/artifact/viewer/src/data/` | Reads the entity `portfolio` from the index. The data layer is the only place that reads a join. |
| `plugins/artifact/viewer/src/shell/portfolio/` (new) | The two pages and the address codec. |
| `plugins/artifact/viewer/src/shell/board/` | Gains the portfolio scope on the address, the five columns, and the chips. It computes no state. |
| `plugins/artifact/viewer/src/shell/workDeck.ts` and `shell/drawer/` | One card for designs with an unread stage. |

## Endpoints

No server. The commands and addresses are in `contracts.md`.

- `uv run shared/portfolio_report.py <name> [--json] [--evidence <path>]`. Exit 0 for a report, also a degraded one. Exit 4 for an invalid portfolio file.
- `gh pr list --state merged --limit 500 --json number,headRefName,mergedAt | uv run shared/portfolio_report.py evidence`. Writes the section `pull_requests`.
- `uv run shared/portfolio_report.py integration [--branch <name>]`. Writes the section `integration`. It runs local git only.
- `tracker.py doctor`. The beads result gains `store` and `store_reason`. A missing `store` key reads as ok. The exit code stays 0.
- Viewer addresses: `#/portfolio`, `#/portfolio/<name>`, and `#/board?portfolio=<name>` with the optional key `member`.

## Data

- The authored file `docs/architecture/portfolios/<name>/portfolio.json`. It holds no state.
- The derived file `.cobuilder/merged-pull-requests.json`, with the sections `pull_requests` and `integration`. `.cobuilder/.gitignore` names it.
- The index entity `portfolio`, and `INDEX_SCHEMA_VERSION` 1.7. A design entity gains `stage: null` and `stage_source: "unread"` when the tracker is unreadable.
- `joins.epic_status` gains the fold state of each epic that a portfolio counts.
- No tracker record kind, no port method change, and no table. The beads doctor details gain two keys.

## Flow

1. A session runs `tracker.py doctor`. When `store` reads `ok`, it runs the pull request refresh.
2. The session runs `gh pr list` into `portfolio_report.py evidence`, then `portfolio_report.py integration`.
3. `portfolio_report.py <name>` loads the portfolio file, reads the plan structure of each member, and reads the tracker snapshot. The fold applies the seven slice rules and the seven epic rules, then the roll-up.
4. `build_index.py` calls the same fold, and writes the entity `portfolio` and `joins.epic_status`. It writes a warning for each degraded part and never stops for one.
5. The viewer loads the index once. The page and the scoped board read the entity through `src/data/`. An epic row opens `#/<program>/build/epics/<epic>`.

## External

- `gh pr list`, read by a session and never by a script. The scripts read its output from standard input.
- Local `git for-each-ref`, `git rev-list --merges --count`, and `git rev-parse --is-shallow-repository`.
- No environment variable and no webhook.
