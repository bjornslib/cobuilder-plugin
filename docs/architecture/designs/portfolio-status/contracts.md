# Contracts: portfolio-status

Every entry below is a prediction from ADR-0055. No code exists yet.

## Endpoints

- **`uv run shared/portfolio_report.py <name> [--json] [--evidence <path>]`.** It prints the portfolio report to stdout. It reads the portfolio file, the tracker, the evidence file, and the slice reports. It writes nothing and it never calls `gh`. Exit 0 on a report, also a degraded report. Exit 4 when the portfolio file is invalid, which has the meaning that `tracker.py` gives exit 4: the input is not valid. Exit 3 never occurs for an unreadable tracker, because that case degrades.
- **`gh pr list --state merged --limit 500 --json number,headRefName,mergedAt | uv run shared/portfolio_report.py evidence`.** The command reads the JSON from standard input, adds the key `fetched`, and writes the `pull_requests` section of `.cobuilder/merged-pull-requests.json`. It warns when the list holds as many pull requests as the limit. It never calls `gh`. It takes no title and no body, so no code relies on the text of a pull request.
- **`uv run shared/portfolio_report.py integration [--branch <name>]`.** The command reads `integration_branch` of the portfolio file, or the `--branch` value. It runs `git for-each-ref --merged <branch> refs/heads refs/remotes` and writes the `integration` section of the evidence file. It runs local git only. It warns when `git rev-parse --is-shallow-repository` answers true. It never reads the subject of a commit.
- **`tracker.py doctor`.** The beads doctor details gain the key `store`, with the value `ok` or `unreadable`, and the key `store_reason` when it is unreadable. No port method and no contract test changes. A missing `store` key reads as ok, so the fake and files results stay as they are. The exit code stays 0. The adapter note names the repair.
- **`#/portfolio`.** The viewer lists the portfolios of the index. A link in the top bar opens it.
- **`#/portfolio/<name>`.** The viewer shows one portfolio. A row of an epic opens `#/<program>/build/epics/<epic>`. The page reads the index only. A link opens the scoped board.
- **`#/board?portfolio=<name>`.** The Kanban board of ADR-0050 scoped to one portfolio. It shows every epic of every member as a card in a status column, and `cards=slices` shows every slice. The address keys are in the next section.
- **`shared/portfolio-report.md`.** A session procedure, in the form of `shared/pull-request-refresh.md`. It names the steps to answer "what is the status of the portfolio".
- **`shared/pull-request-refresh.md` step 5.** The step closes an epic only when every slice of it is closed or skipped. Otherwise it runs `tracker.py add-note <epic> "partial merge"` and leaves the epic in progress.

### The scoped Kanban board

ADR-0050 owns the address `#/board`. This design adds two query keys and one level. Every other key and value reads as before.

| Key | Values | Applies to |
|---|---|---|
| `portfolio` | A portfolio name that the index holds. | Selects the portfolio board. The order of precedence is `program`, then `orphans`, then `portfolio`, as the code of ADR-0050 has it for the first two |
| `member` | A member program of that portfolio. | Narrows the portfolio board to one member |

An unknown `portfolio` shows the program board with a notice that names the value, as an unknown `program` does. An invalid portfolio shows its reason in place of the columns.

| Part | Rule |
|---|---|
| Cards | One epic card for each epic that the portfolio counts. The card carries a tag with the member program, and the epics sit in portfolio order, then epic order. |
| Slices | An epic card expands to its slices, as today. `cards=slices` shows each counted slice in a column, grouped by epic, with the member tag on the group head. |
| Columns | Planned, In progress, Done, Unknown, and Cut. A sixth column for `integrated` would break the five-column fit at 1280 by 800 (ADR-0050), so `integrated` sits in In progress. The board always shows the five columns, also when Unknown or Cut is empty, so a reader sees that no epic is unknown or cut. |
| Epic words | `planned` is Planned. `in progress`, `validated`, and `integrated` are In progress. `merged` and `merged by pull request` are Done. `unknown` is Unknown. `cut` is Cut. The raw word stays on the card. |
| Slice words | The same map for a slice state. A slice that carries the escalated mark sits in In progress. |
| Labels | A card shows a chip for each mark: `table drift`, `tracker unreadable`, `closed early`, `partial merge`, `integrated`, and `escalated`. The chip of a drift line holds the repair command. |
| Header | The header shows the evidence line of the report and the count of warnings. |
| Source | The board reads only the entity `portfolio` of the index, through `src/data/`. It computes no state. |

`build_index.py` writes the epic state of the fold into `joins.epic_status` for each epic that a portfolio counts. The program board, the epic page, and the portfolio board then show one state for one epic. A test lists each value that the index emits for an epic, as the board design requires.

## Data models

### Portfolio file

Path: `docs/architecture/portfolios/<name>/portfolio.json`. The folder name equals `name`.

| Key | Type | Rule |
|---|---|---|
| `name` | string | Equals the folder name. |
| `title` | string | A short name for a reader. |
| `outcome` | string | A state that a reader can check. |
| `integration_branch` | string, optional | The branch where the slice branches of the build meet. The `integration` command reads it. |
| `members` | list | One entry for each member program. |
| `members[].program` | string | A design name or a plan folder name. One portfolio at most holds it. |
| `members[].counts_as` | string, optional | `<program>/<epic>`. The member delivers this epic of another member. |
| `members[].slice_branch` | string, optional | A branch name with one `{n}`, such as `claude/sn-w3-n{n}`. The fold matches a ref name to a slice number with it, after it drops a remote prefix and compares the number as an integer. |
| `members[].left` | object, optional | `{ "date": "<date>", "reason": "<text>" }`. A left member counts for nothing. |

### Evidence file

Path: `.cobuilder/merged-pull-requests.json`. It is derived, and `.cobuilder/.gitignore` names it. Two commands write it, and each writes its own section.

```json
{
  "fetched": "<date>", "limit": 500,
  "pull_requests": [ { "number": 65, "headRefName": "design/x/e1", "mergedAt": "<date>" } ],
  "integration": { "branch": "claude/sn-pov-build", "tip": "<commit>", "fetched": "<date>", "merge_commits": 41, "merged_refs": ["claude/sn-w3-n29", "origin/claude/sn-w3-n30"] }
}
```

The fold stays pure. It maps each name in `merged_refs` to a slice through the `slice_branch` pattern of a member. `merge_commits` comes from `git rev-list --merges --count`, and the report prints it beside the number of refs that matched a slice, so a gap shows.

A merged pull request reaches an epic through, in this order, a tracker `tracks` list, a head branch that equals the branch of the epic in the tracker or in `goal.json`, and a head branch `design/<program>/<epic slug>`. A title and a body never match. A pull request carries a slice only when every slice of its epic that is not cut is closed, so a slice reads `merged` only when its whole epic has closed.

### Index entity `portfolio`

`INDEX_SCHEMA_VERSION` becomes 1.7.

| Key | Meaning |
|---|---|
| `id`, `name`, `title`, `outcome` | Copied from the portfolio file. |
| `status` | `ok` or `invalid`. An invalid portfolio holds `reason` and no counts. |
| `evidence` | `{ "tracker": "ok", "unreadable", or "none", "reason": text or null, "merged_pull_requests": date or null }`. |
| `members[]` | One row for each member: `program`, `stage`, `stage_source`, `left`, `counts_as`, and `slices`, a count for each of the seven states. |
| `slices[]` | One row for each counted slice: `id`, `epic`, `member`, `n`, `title`, `state`, `marks`, and `evidence`. The board reads these rows. |
| `epics[]` | One row for each epic: `id`, `member`, `state`, `board_state`, `marks`, `evidence`, and the seven-state counts of its slices. The state is one of the seven slice states, and `merged by pull request` in the degraded case. |
| `totals` | The seven-state counts of slices and of epics, with `cut` outside the total. |
| `score` | `{ "mean", "lowest", "lowest_slice", "unscored", "escalated" }`. |
| `hours` | `{ "human", "ai", "known", "closed" }`. The two figures stay apart. |
| `drift[]` | `{ "id", "table_says", "derived", "repair" }`. A drift row changes no count. |
| `unmatched_pull_requests[]` | Merged pull requests that reached no epic. Each row holds `number`, `headRefName`, and `mergedAt` from `gh`. |
| `warnings[]` | Unknown member, slice number clash, and an unreadable tracker. |

A design entity gains `stage: null` and `stage_source: "unread"` when the tracker is unreadable and the design holds no stage.

### Seven slice states

`cut`, `merged`, `integrated`, `validated`, `in progress`, `planned`, `unknown`. The order of progress is planned, in progress, validated, integrated, merged. The rules, and the seven rules for an epic, are in ADR-0055 section 3.
