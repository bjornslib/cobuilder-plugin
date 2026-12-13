# Contracts: portfolio-status

Every entry below is a prediction from ADR-0055. No code exists yet.

## Endpoints

- **`uv run shared/portfolio_report.py <name> [--json] [--evidence <path>]`.** It prints the portfolio report to stdout. It reads the portfolio file, the tracker, the evidence file, and the slice reports. It writes nothing and it never calls `gh`. Exit 0 on a report, also a degraded report. Exit 4 when the portfolio file is invalid, which has the meaning that `tracker.py` gives exit 4: the input is not valid. Exit 3 never occurs for an unreadable tracker, because that case degrades.
- **`gh pr list --state merged --limit 500 --json number,title,headRefName,body,mergedAt | uv run shared/portfolio_report.py evidence`.** The command reads the JSON from standard input, adds the key `fetched`, and writes `.cobuilder/merged-pull-requests.json`. It warns when the list holds as many pull requests as the limit. It never calls `gh`.
- **`tracker.py doctor`.** The result gains the key `store`, with the value `ok` or `unreadable`, and the key `store_reason` when it is unreadable. The exit code stays 0. The adapter note names the repair.
- **`#/portfolio`.** The viewer lists the portfolios of the index. A link in the top bar opens it.
- **`#/portfolio/<name>`.** The viewer shows one portfolio. A row of an epic opens `#/<program>/build/epics/<epic>`. The page reads the index only.
- **`shared/portfolio-report.md`.** A session procedure, in the form of `shared/pull-request-refresh.md`. It names the steps to answer "what is the status of the portfolio".
- **`shared/pull-request-refresh.md` step 5.** The step closes an epic only when every slice of it is closed or skipped. Otherwise it runs `tracker.py add-note <epic> "partial merge"` and leaves the epic in progress.

## Data models

### Portfolio file

Path: `docs/architecture/portfolios/<name>/portfolio.json`. The folder name equals `name`.

| Key | Type | Rule |
|---|---|---|
| `name` | string | Equals the folder name. |
| `title` | string | A short name for a reader. |
| `outcome` | string | A state that a reader can check. |
| `members` | list | One entry for each member program. |
| `members[].program` | string | A design name or a plan folder name. One portfolio at most holds it. |
| `members[].counts_as` | string, optional | `<program>/<epic>`. The member delivers this epic of another member. |
| `members[].left` | object, optional | `{ "date": "<date>", "reason": "<text>" }`. A left member counts for nothing. |

### Merged pull request evidence

Path: `.cobuilder/merged-pull-requests.json`. It is derived, and `.cobuilder/.gitignore` names it. The shape is `{ "fetched": "<date>", "limit": 500, "pull_requests": [ ... ] }`, with the fields that the command above reads.

A merged pull request reaches an epic through, in this order, a tracker `tracks` list, a body line `Tracks: <program>/<epic>`, and a head branch `design/<program>/<epic slug>`. It carries a slice when a body line `Slices: <program>/<n>, ...` names the slice, or when it has no `Slices` line and every slice of the epic that is not cut is closed.

### Index entity `portfolio`

`INDEX_SCHEMA_VERSION` becomes 1.7.

| Key | Meaning |
|---|---|
| `id`, `name`, `title`, `outcome` | Copied from the portfolio file. |
| `status` | `ok` or `invalid`. An invalid portfolio holds `reason` and no counts. |
| `evidence` | `{ "tracker": "ok", "unreadable", or "none", "reason": text or null, "merged_pull_requests": date or null }`. |
| `members[]` | One row for each member: `program`, `stage`, `stage_source`, `left`, `counts_as`, and `slices`, a count for each of the six states. |
| `epics[]` | One row for each epic: `id`, `member`, `state`, `board_state`, `marks`, `evidence`, and the six-state counts of its slices. The state is one of the six slice states, and `merged by pull request` in the degraded case. |
| `totals` | The six-state counts of slices and of epics, with `cut` outside the total. |
| `score` | `{ "mean", "lowest", "lowest_slice", "unscored", "escalated" }`. |
| `hours` | `{ "human", "ai", "known", "closed" }`. The two figures stay apart. |
| `drift[]` | `{ "id", "table_says", "derived", "repair" }`. A drift row changes no count. |
| `unmatched_pull_requests[]` | Merged pull requests that reached no epic. |
| `warnings[]` | Unknown member, slice number clash, and an unreadable tracker. |

A design entity gains `stage: null` and `stage_source: "unread"` when the tracker is unreadable and the design holds no stage.

### Six slice states

`cut`, `merged`, `validated`, `in progress`, `planned`, `unknown`. The rules, and the six rules for an epic, are in ADR-0055 section 3.
