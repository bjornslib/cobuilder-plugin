# Epic Technical Solution Design: E4 — The portfolio Kanban board

Feature: portfolio-status
Epic ID: E4

## Scope and Intent

E4 adds a portfolio scope to the Kanban board of ADR-0050. The address `#/board?portfolio=<name>` shows every counted epic of every member as a card in five columns, and `cards=slices` shows every counted slice. The board reads the entity `portfolio` and computes no state. ADR-0055 amends ADR-0050 for the new level.

The epic has four observable ends. The scoped board opens with five columns. The Cards switch lists the slices. The chips, the header, and the member filter show the marks and the evidence. The last slice runs the whole chain on a fixture repo shaped like the AWAMS repo and ends in a browser. The order is 17, 18, 19, 20. Slice 17 is the tracer bullet.

Inside the boundary: `src/shell/board/`, the data layer, and the fixture and chain test of slice 20. Outside the boundary: the program board and the orphan board (they change only by the unread card of E1), the Work drawer, and the fold.

## Files Touched

A path that starts with `src/` sits under `plugins/artifact/viewer/`.

| Path | Slice | New |
|---|---|---|
| `src/data/types/board.ts`, `BoardRows.portfolios` | 17 | no |
| `src/data/board.ts`, `boardRowsOf` | 17 | no |
| `src/shell/board/address.ts`, the level `portfolio` and the keys `portfolio` and `member` | 17, 19 | no |
| `src/shell/board/status.ts`, `PORTFOLIO_COLUMNS`, `portfolioColumnOf`, `portfolioSliceColumnOf` | 17, 18 | no |
| `src/shell/board/portfolioBoard.ts` | 17, 18, 19 | yes |
| `src/shell/board/model.ts`, `shape.ts` | 17, 18 | no |
| `src/shell/board/columns.tsx`, `epicCard.tsx`, `sliceRow.tsx` | 17, 18 | no |
| `src/shell/board/KanbanPage.tsx`, `headingBand.tsx`, `commandRow.tsx`, `notice.tsx` | 17, 19 | no |
| `src/shell/board/markChips.tsx`, `evidenceBand.tsx` | 19 | yes |
| `src/shell/portfolio/memberTable.tsx`, a link to the scoped board | 19 | no |
| `src/shell/board/portfolioAddress.test.ts`, `portfolioStatus.test.ts`, `PortfolioBoard.test.tsx` | 17 | yes |
| `src/shell/board/PortfolioSlices.test.tsx` | 18 | yes |
| `src/shell/board/PortfolioChips.test.tsx` | 19 | yes |
| `src/data/testSupport/portfolio/awamsEntity.json` | 20 | yes |
| `src/shell/portfolio/AwamsChain.test.tsx` | 20 | yes |
| `tests/_portfolio_corpus.py` (also callable as a script), `tests/_portfolio_git_support.py`, `tests/test_portfolio_awams_chain.py`, `tests/fixtures/portfolio/awams-shaped/` | 20 | yes |
| `plugins/artifact/.claude-plugin/plugin.json`, `plugins/implement/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` | 20 | no |
| `plugins/artifact/viewer/index.html` | 17 to 20 | no |

## Types & Signatures

The shapes are in `03-program-design.md`. This section fixes the contracts that RED pins.

### The address

| Key | Values | Rule |
|---|---|---|
| `portfolio` | A portfolio name that the index holds. | Selects the scoped board. It reads after `program` and `orphans`, so both win over it. The order is `program`, `orphans`, `portfolio`, and `contracts.md` states the same. |
| `member` | A member program of that portfolio. | Narrows the board to one member. An unknown member shows the full board with a notice. |

An unknown `portfolio` shows the program board with the notice `unknown-portfolio`. An invalid portfolio shows its reason in place of the columns. `readBoardAddress` writes the keys in this order: `portfolio`, `member`, `q`, `sort`, `cards`, `hide`. Every older address reads as before.

### The columns and the words

`PORTFOLIO_COLUMNS` holds Planned, In progress, Done, Unknown, and Cut, in this order. The last two carry `shape: null`, as the stage columns do, and they reuse the badge classes `planned` and `superseded` of `columns.tsx`. The board adds no glyph and no colour.

| Word of an epic or a slice | Column |
|---|---|
| `planned` | Planned |
| `in progress`, `validated`, `integrated` | In progress |
| `merged`, `merged by pull request` | Done |
| `unknown` | Unknown |
| `cut` | Cut |

A slice with the mark `escalated` sits in In progress. A word that the map does not name reads In progress, and the test fails until the map lists it. The program board keeps `STATUS_COLUMNS` with three columns, and E2 slice 11 maps the fold words there. On that board `merged by pull request` reads Done, `cut` reads Done as `superseded` does, and `unknown` reads In progress as it does today.

`defaultHide("portfolio")` is empty. The Hide control still collapses a column to a rail, and the last visible column refuses, as ADR-0050 sets.

### The model

```ts
export interface PortfolioEpicCardModel {
  epic: PortfolioEpic; member: string; slices: PortfolioSlice[];
  statusWord: string; marks: PortfolioMark[]; href: string | null;
}
export function portfolioColumns(entity: PortfolioEntity, address: BoardAddress, designIds: ReadonlySet<string>): BoardColumn[];
export function portfolioSliceColumns(entity: PortfolioEntity, address: BoardAddress): BoardColumn[];
```

Epic cards sit in portfolio order, then epic order. The member tag shows the member program. Search `q` matches the epic id, the title, the member, and the slice titles. `BoardCounts` gains `epics` and `slices` pairs that read the entity.

## Slice Decomposition

1. **The scoped board shows every epic in five columns.** No dependency inside E4. It needs the entity reader of slice 14. It adds the address level, the five columns, the status map, the card, and the notices.
2. **The Cards switch lists every counted slice.** Depends on 1. It adds the slice grouping, the member tag on the group head, the escalated rule, and the expand of an epic card.
3. **Chips, the evidence header, and the member filter.** Depends on 1 and 2. It adds the chips and their repair command, the header line with the warning count, the `member` key, and the page link.
4. **The AWAMS-shaped fixture runs the whole chain to the board.** Depends on E2 slice 11 and slices 15 to 19. It adds no product code. It proves the chain.

## Test Plan

Viewer tests run with `cd plugins/artifact/viewer && npm run test`.

- Slice 17, `src/shell/board/portfolioAddress.test.ts`. Both keys read and write. `program` wins over `portfolio`, and `orphans` wins over it. Each older address round trips unchanged. An unknown value gives the notice.
- Slice 17, `src/shell/board/portfolioStatus.test.ts`. It lists each epic word of `contracts.md` and the column that each reads. A word that the list lacks must fail the test. The three program board columns and the check of each reader of `joins.epic_status` belong to E2 slice 11, and not to this slice.
- Slice 17, `src/shell/board/PortfolioBoard.test.tsx`. Five columns show, also with Unknown and Cut empty. Each epic card carries a member tag. A reader of the card and a reader of the epic page see one state, from `joins.epic_status`.
- Slice 18, `src/shell/board/PortfolioSlices.test.tsx`. Every counted slice shows once, grouped by epic, with the member tag on the group head. An escalated slice sits in In progress. The shown count equals `totals`.
- Slice 19, `src/shell/board/PortfolioChips.test.tsx`. One chip for each of the six marks. The drift chip holds the repair command. The header shows the evidence line and the count of warnings. `member` narrows the cards and the counts. The page link opens the scoped board.
- Browser check for each slice with the ChromeDevTools MCP tools and real pointer input, at 1280 by 800. Slice 17 confirms that five columns fit. Slice 18 clicks the switch. Slice 19 clicks a chip and a member link.

Slice 20, the chain.

- `tests/test_portfolio_awams_chain.py` builds the fixture of `03-program-design.md`, runs the evidence commands, the report, and `build_index.py` as processes, and compares the entity with `src/data/testSupport/portfolio/awamsEntity.json`. A second case runs the chain with a readable fake tracker and expects the same counts for the slices that the tracker holds.
- `src/shell/portfolio/AwamsChain.test.tsx` draws the page and the board from the golden entity. For each epic, the state on the page, the state on the board, and `joins.epic_status` are equal.
- The golden entity must not change between runs. The chain test pins `FoldInputs.today`. `_portfolio_git_support.py` sets `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE`. If a value still varies, the compare strips `integration.tip` and every date first.
- Browser check on the built viewer. A `tmp_path` fixture goes away after pytest, and `build_index.py` writes only to `<repo>/.cobuilder-architect/self`. So run `uv run tests/_portfolio_corpus.py <folder>`, which writes the AWAMS-shaped repo to the folder. Then run, in order, `git init` and the merge history, `portfolio_report.py evidence` with the canned JSON, `portfolio_report.py integration`, and `build_index.py --repo <folder>`. Run `migrate_bundle.py` from the folder, then start `plugins/artifact/scripts/view_server.py`. Open `#/portfolio`, `#/portfolio/awams-pov`, and `#/board?portfolio=awams-pov`. Click the top bar link, an epic row, and a board card, and read the same state for the same epic on all three pages.
- Guards: `tests/test_viewer_build.py`, `tests/test_plugin_manifests.py` (the version match), and the full `uv run pytest tests -q -m ''` run before the pull request merges.

## Risks & Open Questions

- **The precedence of the keys.** The code lets `program` win over `orphans`, and `contracts.md` now says the same. This design puts `portfolio` last.
- **Five columns at 1280 by 800.** ADR-0050 holds the fit of five columns for stages. The status columns now number five too. The browser check at that size decides if the narrow column width of 176 px still fits.
- **A word that the map misses.** An epic word that the board does not know reads In progress. The test lists each emitted word, and the Python list test and the viewer list test read one list that people keep by hand.
- **A large portfolio.** The AWAMS case holds about 50 slices. A bigger portfolio needs the Find field and the hide control. The board adds no paging.
- **The fixture bundle for the browser check.** The fixture repo needs a viewer copy under `.cobuilder-architect/self/viewer/`. `migrate_bundle.py` writes it, and CLAUDE.md says to run it from the repo and not from the plugin cache. A run from the cache would write an older viewer.
- **The version bump.** The viewer and `shared/` reach installed copies only with a bump in `plugin.json` and `marketplace.json`. A test checks that the two match. Slice 20 holds the bump so one commit carries it.
- **Intent unknown 4.** Some reader of an epic state may hold a private word map. RED greps for each reader of `epic_status` and `epicState` before slice 11 and records the list. Slice 11 changes each reader. Slice 17 only adds the five columns.
