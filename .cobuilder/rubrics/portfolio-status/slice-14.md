# Rubric: Slice 14: The page lists the portfolios and the top bar opens it

Feature: `portfolio-status`
Epic: `portfolio-status/E3`: The portfolio status page
Slice goal: In a browser, the top bar link opens `#/portfolio`, and the page lists each portfolio of the index with its outcome. An index with no portfolio shows no link. The address then shows an empty state with its reason.
Test command: `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `src/data/portfolio.test.ts`, `src/shell/portfolio/address.test.ts`, `src/shell/portfolio/PortfolioList.test.tsx`, `src/shell/TopBar.portfolio.test.tsx`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

## Browser setup

Run these commands from a shell, in this order. Then open the page.

1. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status/plugins/artifact/viewer && npm run build`
2. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run shared/migrate_bundle.py --bundle-dir <bundle>`
3. Put an index in the bundle that holds the entity `portfolio`, shaped as contracts.md "Index entity portfolio". Use the index that `build_index.py` writes on a fixture repo of `tests/fixtures/portfolio/`, or copy the hand-written index of `src/data/testSupport/portfolio/` to `data/index.json`. Add one invalid portfolio to that index for C2.
4. Serve the bundle with `plugins/artifact/scripts/view_server.py`. Keep a second bundle with no portfolio for C3.

Page: `http://127.0.0.1:62583/active/viewer/index.html`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools to read the accessibility tree and the screenshot. Use real pointer input for each click.

## Criteria

### C1: The top bar link opens the list [CRITICAL]

**Must be true:** When the index holds at least one portfolio, the top bar shows a link to `#/portfolio`. A click writes `#/portfolio`, and the pane shows the list. On a portfolio address the link carries `aria-current="page"` (epic-E3-design.md "Rules of the model", interaction-design.md 5.1).

**Evidence to check:**
- Open the viewer on the bundle with portfolios. Click the link with real pointer input. Read the address and the accessibility tree.
- Read `aria-current` of the link on the list page, and on any other page.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/TopBar.portfolio.test.tsx`.

**Scoring:**
- 1.0 = the click writes `#/portfolio`, the list shows, and the link carries `aria-current="page"` only on portfolio addresses.
- 0.5 = the list shows, but the link shows no selected state.
- 0.0 = the link is missing, or the click opens another page.

### C2: The list shows each portfolio with its title, outcome, status, and link [CRITICAL]

**Must be true:** The list shows one row for each portfolio of the index. Each row holds the title, the outcome, the status, and a link to `#/portfolio/<name>`. An invalid portfolio shows the status `invalid`.

**Evidence to check:**
- Read the accessibility tree of the list. Count the rows and compare with the count of portfolios in the index.
- Read the row of the invalid portfolio. Its status chip reads `invalid`.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/portfolio/PortfolioList.test.tsx`.

**Scoring:**
- 1.0 = one row for each portfolio with all four parts, and `invalid` shows for the bad one.
- 0.5 = the rows show, but one part is missing.
- 0.0 = the list is empty for an index that holds a portfolio.

### C3: An index with no portfolio shows no link, and the address shows an empty state [CRITICAL]

**Must be true:** With no entity `portfolio`, and with an index of schema 1.6, the top bar shows no link. The typed address `#/portfolio` shows the empty state "No portfolio file exists in docs/architecture/portfolios." The shell shows no unknown-id page and no error.

**Evidence to check:**
- Open the second bundle. Read the top bar. Type `#/portfolio` into the address bar. Read the pane text and the console messages.
- Run `cd plugins/artifact/viewer && npx vitest run src/data/portfolio.test.ts`. Read the cases for a missing entity and for schema 1.6.

**Scoring:**
- 1.0 = no link, the empty state with its reason, and a clean console.
- 0.5 = the empty state shows, but the console holds an error, or the link shows.
- 0.0 = the address shows the unknown-id page of the work route.

### C4: An unknown name shows the list with a notice that names the value

**Must be true:** The address `#/portfolio/<name>` with a name that the index does not hold shows the list. A notice names the value.

**Evidence to check:**
- Open `#/portfolio/nothing-here`. Read the pane. The list shows, and a notice holds the words `nothing-here`.

**Scoring:**
- 1.0 = the list and the notice with the value.
- 0.5 = the list shows with no notice.
- 0.0 = the page shows an error or an empty pane.

### C5: The address codec round trips and does not take a longer path

**Must be true:** `#/portfolio` and `#/portfolio/` read as the list. `#/portfolio/a%20b` reads the name `a b`. A longer path such as `#/portfolio/a/b` reads null and falls to the work route.

**Evidence to check:**
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/portfolio/address.test.ts`. Read the cases.
- Reload the page on `#/portfolio`. The list shows again.

**Scoring:**
- 1.0 = every case passes, and a reload gives the same view.
- 0.5 = the cases pass, but a reload loses the view.
- 0.0 = the address test fails.

### C6: The repository gates hold and the built viewer is committed

**Must be true:** `npm run typecheck`, `npm run test`, and `npm run build` pass, with no test skipped. The committed `plugins/artifact/viewer/index.html` matches the build.

**Evidence to check:**
- Run the three commands in the viewer folder. Run `uv run pytest tests/test_viewer_build.py -q` after the build.

**Scoring:**
- 1.0 = all pass, and no test skips.
- 0.5 = the commands pass, but the build test fails because `index.html` is stale.
- 0.0 = any command fails.

## Regression check
- `uv run pytest tests -q` passes.
- The older route tests and the board tests pass: `cd plugins/artifact/viewer && npx vitest run src/shell`.
- Every older address reads as before, including `#/board` and a design address.
- Files outside the slice scope stay unchanged: `shared/`, the Work drawer, and the epic page.

## Out of scope: do not penalise
- The page of one portfolio, its member table, and its epic rows, which slice 15 owns.
- Drift lines, warnings, and the evidence header, which slice 16 owns.
- The scoped board and the link to it, which slices 17 and 19 own.
