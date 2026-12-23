# Rubric: Slice 20: The AWAMS-shaped fixture runs the whole chain to the board

Feature: `portfolio-status`
Epic: `portfolio-status/E4`: The portfolio Kanban board
Slice goal: The fixture repo has no tracker database, several programs, merged pull requests, the branch `claude/sn-pov-build`, and slice branches `claude/sn-w3-n<NN>`. The evidence commands, the report, and the index build run in order. The index entity equals the golden file. In a browser, the page and the board show one state for each epic, and the epic page shows the same state.
Test command: `uv run pytest tests/test_portfolio_awams_chain.py tests/test_plugin_manifests.py tests/test_viewer_build.py -q && cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `tests/test_portfolio_awams_chain.py`, `src/shell/portfolio/AwamsChain.test.tsx`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

This slice adds no product code. It adds a fixture, two chain tests, a golden file, and a version bump.

## Browser setup

Run these commands from a shell, in this order.

1. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run tests/_portfolio_corpus.py <folder>`. The folder is a new, empty folder outside the worktree.
2. In `<folder>`, run `git init` and the merge history that the script prints or writes. Then run `portfolio_report.py evidence` with the canned JSON, `portfolio_report.py integration`, and `build_index.py --repo <folder>`.
3. Build the viewer: `cd plugins/artifact/viewer && npm run build`.
4. From the worktree root, run `uv run shared/migrate_bundle.py --bundle-dir <folder>/.cobuilder-architect/self`. Run it from the worktree and not from the plugin cache.
5. Serve that bundle with `plugins/artifact/scripts/view_server.py`.

Page: `http://127.0.0.1:62583/active/viewer/index.html`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools to read the accessibility tree and the screenshot. Use real pointer input for each click.

## Criteria

### C1: The chain test passes, and the entity equals the golden file [CRITICAL]

**Must be true:** `tests/test_portfolio_awams_chain.py` builds the fixture, runs the evidence commands, the report, and `build_index.py` as processes, and compares the entity with `src/data/testSupport/portfolio/awamsEntity.json`. A second case runs the chain with a readable fake tracker. It gives the same counts for the slices that the tracker holds (epic-E4-design.md "Test Plan", slice 20).

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_awams_chain.py -q`. Read that no case skips.
- Read that the test runs each step as a process.

**Scoring:**
- 1.0 = both cases pass, and no case skips.
- 0.5 = the first case passes, and the second case is missing.
- 0.0 = a case fails, or the golden file is missing.

### C2: The golden file holds no varying value [CRITICAL]

**Must be true:** Two runs of the chain give an equal entity. `today` and the git dates are pinned. The golden file holds no temporary path, no current date, and no commit id that varies.

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_awams_chain.py -q` twice. Both pass.
- Run `grep -nE "/tmp/|/var/folders|pytest-of" plugins/artifact/viewer/src/data/testSupport/portfolio/awamsEntity.json`. It prints nothing.
- Build the fixture twice in two folders with the steps of the browser setup. Compare the two entities with `diff`. They are equal, or they differ only in the fields that the test strips: `integration.tip` and the dates.

**Scoring:**
- 1.0 = two runs agree, and no varying value shows in the golden file.
- 0.5 = the runs agree only after the compare strips a field that the design does not list.
- 0.0 = the second run fails.

### C3: The fixture has the shape of the AWAMS repo, and a script writes it to a folder

**Must be true:** The fixture repo has no tracker database. It holds several programs, merged pull requests in the canned JSON, the branch `claude/sn-pov-build`, and slice branches named `claude/sn-w3-n<NN>`. `uv run tests/_portfolio_corpus.py <folder>` writes it to a folder and exits 0.

**Evidence to check:**
- Run the script into a new folder. Read `echo $?`.
- In the folder, run `ls .beads` and read that no database file exists. Run `git branch --list "claude/*"` after the merge history runs. Read that `claude/sn-pov-build` and the slice branches show.
- Count the programs in `docs/architecture/portfolios/*/portfolio.json`. The count of members is more than two.

**Scoring:**
- 1.0 = the script exits 0, and the folder holds every part of the shape.
- 0.5 = the folder holds the shape, but one part is missing, for example no merged pull request.
- 0.0 = the script fails, or the folder holds a tracker database.

### C4: The page, the board, and the epic page show one state for each epic [CRITICAL]

**Must be true:** For each epic, the state word on `#/portfolio/<name>`, on `#/board?portfolio=<name>`, and on the epic page equals `joins.epic_status` for that epic. The three pages agree for an epic that reads `integrated`, for one that reads `merged by pull request`, and for one that reads `unknown`.

**Evidence to check:**
- Open `#/portfolio`, click the top bar link, then the portfolio row. Read the evidence header: the tracker is unreadable, and the repair steps show.
- For three epics of the fixture, read the word on the page. Click the epic row and read the epic page word. Open the board address and read the column and the raw word of the same epic card.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/portfolio/AwamsChain.test.tsx`.
- Read the console messages. They hold no error.

**Scoring:**
- 1.0 = the three words agree for each of the three epics, the header shows, and the console is clean.
- 0.5 = the words agree, but the header or a column is wrong for one epic.
- 0.0 = any epic shows two different words.

### C5: The version bump matches in both places

**Must be true:** The version of `plugins/artifact/.claude-plugin/plugin.json` and the version of `plugins/implement/.claude-plugin/plugin.json` match `.claude-plugin/marketplace.json`. Each is higher than the version on `master`. One commit holds the bump.

**Evidence to check:**
- Run `uv run pytest tests/test_plugin_manifests.py -q`.
- Run `git diff master -- plugins/artifact/.claude-plugin/plugin.json plugins/implement/.claude-plugin/plugin.json .claude-plugin/marketplace.json`. Each file shows a higher version.

**Scoring:**
- 1.0 = the test passes, and all three versions rose.
- 0.5 = the test passes, but one plugin did not rise.
- 0.0 = the test fails.

### C6: The slice adds no product code

**Must be true:** The slice adds the fixture, the corpus script, the two chain tests, the golden file, the version bump, and the rebuilt `index.html`. It changes no file of `shared/*.py` and no viewer source file other than the new tests.

**Evidence to check:**
- Run `git diff --stat <commit before the slice>..HEAD`. List each path. Compare with the list of epic-E4-design.md "Files Touched" for slice 20.

**Scoring:**
- 1.0 = every path is on the list.
- 0.5 = one extra path shows, and the slice record gives its reason.
- 0.0 = a product file of `shared/` or the viewer source changes.

### C7: The full test run passes before the pull request

**Must be true:** The whole Python suite with every marker, and the viewer gates, pass.

**Evidence to check:**
- Run `uv run pytest tests -q -m ''`.
- Run `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`.

**Scoring:**
- 1.0 = both pass, and no test skips beyond the one that needs `bd` on the PATH.
- 0.5 = one slow test fails for a cause outside this feature, and the slice record names it.
- 0.0 = any other failure.

## Regression check
- Every test that passed before this slice passes now.
- The slices 1 to 19 behaviour is unchanged.

## Out of scope: do not penalise
- A run on the real AWAMS repo. The first run there answers the three unknowns of `intent.json`.
- A bigger portfolio than about 50 slices, and any paging of the board.
- Any change to the fold, the report, or the pages.
