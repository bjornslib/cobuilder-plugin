# Rubric: Slice 15: The page shows one portfolio with its members and epic rows

Feature: `portfolio-status`
Epic: `portfolio-status/E3`: The portfolio status page
Slice goal: `#/portfolio/<name>` shows the outcome, the evidence line, the member table with counts, and the epic rows of each member. A click on an epic row opens `#/<program>/build/epics/<epic>`. The epic shows the same state on both pages. The step of `shared/portfolio-report.md` that gives the viewer link `#/portfolio/<name>` exists.
Test command: `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `src/shell/portfolio/PortfolioPage.test.tsx`, `src/shell/portfolio/PortfolioRoute.test.tsx`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

## Browser setup

1. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status/plugins/artifact/viewer && npm run build`
2. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run shared/migrate_bundle.py --bundle-dir <bundle>`
3. Put an index in the bundle that holds one valid portfolio with at least two members. One member is a design, one is a plan folder with no design, and one has a `left` value. Use the index that `build_index.py` writes on a fixture repo of `tests/fixtures/portfolio/`, or copy the hand-written index of `src/data/testSupport/portfolio/`.
4. Serve the bundle with `plugins/artifact/scripts/view_server.py`.

Page: `http://127.0.0.1:62583/active/viewer/index.html#/portfolio/<name>`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools to read the accessibility tree and the screenshot. Use real pointer input for each click.

## Criteria

### C1: The page shows the outcome, the evidence line, the headline, and the member table [CRITICAL]

**Must be true:** The page shows one `h1` with the portfolio title, the outcome, the evidence line, and the headline. The headline reads like "20 of 45 slices merged, 8 integrated, 3 validated, 2 in progress, 12 planned, and 4 cut outside the total". It drops a state with a zero count, and it shows no percentage. The member table shows one `h2` for each member with its stage and its counts (epic-E3-design.md "Rules of the model", interaction-design.md 5.2 and 8.2).

**Evidence to check:**
- Open `#/portfolio/<name>`. Read the accessibility tree: one `h1`, one `h2` for each member.
- Read the headline. Compare each count with `totals` of the entity. Search the page text for `%`. None shows.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/portfolio/PortfolioPage.test.tsx`.

**Scoring:**
- 1.0 = every part shows, the headline equals `totals`, zero states drop, and no percentage shows.
- 0.5 = the parts show, but the headline shows a zero state or a percentage.
- 0.0 = the page is empty, or it shows another portfolio.

### C2: A click on an epic row opens the epic page, and both pages show one state [CRITICAL]

**Must be true:** A click on an epic row writes `#/<program>/build/epics/<epic>`. The epic page shows the same state word as the row. The page model copies the state of the entity and derives none.

**Evidence to check:**
- Click an epic row with real pointer input. Read the address. Read the state word of the epic page and compare it with the word of the row.
- Press the browser back button. The page returns with the same view.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/portfolio/PortfolioRoute.test.tsx`. The test compares the row state with `joins.epic_status`.

**Scoring:**
- 1.0 = the address is right, the words are equal, and back restores the page.
- 0.5 = the address is right, but the words differ for one epic.
- 0.0 = the click opens another page, or the page computes its own state.

### C3: A member with no design shows its rows with no link, and a left member sits under Left [CRITICAL]

**Must be true:** A member that is a plan folder with no design shows its epic rows with no link and a title that says why. A left member sits under a Left list and shows no counts. A member with no counted epic reads "No epic is counted for this member."

**Evidence to check:**
- In the browser, read the rows of the plan folder member. They hold no link. Hover one and read its title text.
- Read the Left list. It names the left member with its date and reason.
- Run the matching cases of `PortfolioPage.test.tsx`.

**Scoring:**
- 1.0 = no link and a reason for the plan member, and the left member under Left with no counts.
- 0.5 = one of the two works.
- 0.0 = the plan member shows a link that opens an unknown page, or the left member shows counts.

### C4: A reload keeps the view, and a member head toggles

**Must be true:** A reload of `#/portfolio/<name>` gives the same page. Each member shows expanded by default. The head toggle carries `aria-expanded` and collapses and expands its rows on a press.

**Evidence to check:**
- Reload the page. Read the same parts as C1.
- Read `aria-expanded` of a member head. Press it, and read the value again. Press again and read the value.

**Scoring:**
- 1.0 = the reload gives the same page, and the toggle works both ways.
- 0.5 = the reload works, but the toggle sets no `aria-expanded`.
- 0.0 = the reload shows the list or an error.

### C5: The report procedure gives the viewer link

**Must be true:** `shared/portfolio-report.md` holds one step that gives the viewer link `#/portfolio/<name>` to the person who asked. Each command that the file names still exists.

**Evidence to check:**
- Run `grep -n "#/portfolio/" shared/portfolio-report.md`. A match shows in a numbered step.
- Run `uv run pytest tests/test_portfolio_doc_references.py -q`.
- Run the viewer link from that step on the served bundle. It opens the page of C1.

**Scoring:**
- 1.0 = the step exists, the test passes, and the link opens the page.
- 0.5 = the step exists, but it names a wrong address form.
- 0.0 = the file holds no viewer link.

### C6: The repository gates hold and the built viewer is committed

**Must be true:** `npm run typecheck`, `npm run test`, and `npm run build` pass, with no test skipped. The committed `plugins/artifact/viewer/index.html` matches the build.

**Evidence to check:**
- Run the three commands in the viewer folder. Run `uv run pytest tests/test_viewer_build.py -q`.

**Scoring:**
- 1.0 = all pass, and no test skips.
- 0.5 = the commands pass, but the build test fails.
- 0.0 = any command fails.

## Regression check
- `uv run pytest tests -q` passes.
- The page of slice 14 and the older routes work as before.
- Files outside the slice scope stay unchanged: `shared/` except `shared/portfolio-report.md`, the fold, and the epic page itself.

## Out of scope: do not penalise
- Drift lines, warnings, programs in no portfolio, and the evidence repair steps, which slice 16 owns.
- The invalid reason in place of counts, which slice 16 owns.
- The link to the scoped board and the member links to it, which slice 19 owns.
