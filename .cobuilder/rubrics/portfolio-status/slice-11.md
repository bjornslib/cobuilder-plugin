# Rubric: Slice 11: The index holds the portfolio and one epic state

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: `build_index.py` writes the entity `portfolio` and `joins.epic_status` for each counted epic, with `INDEX_SCHEMA_VERSION` 1.7. An invalid portfolio file gives `status: "invalid"` and a warning, and the build still writes. A repo with no portfolio file gives the same index as before. Each viewer reader of `joins.epic_status` reads the fold words. A browser shows a counted epic on the program board and on its epic page.
Test command: `uv run pytest tests -q && cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `tests/test_build_index_portfolio.py`, `tests/test_portfolio_epic_status_words.py`, `src/shell/board/programStatusWords.test.ts`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

## Browser setup

1. Build a fixture repo from `tests/fixtures/portfolio/` with a portfolio file and a fake tracker. Run `uv run shared/build_index.py --repo <fixture>`.
2. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status/plugins/artifact/viewer && npm run build`
3. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run shared/migrate_bundle.py --bundle-dir <fixture>/.cobuilder-architect/self`
4. Serve that bundle with `plugins/artifact/scripts/view_server.py`.

Page: `http://127.0.0.1:62583/active/viewer/index.html`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools and real pointer input.

## Criteria

### C1: The index holds the entity with every key, and the schema reads 1.7 [CRITICAL]

**Must be true:** For a valid portfolio, the index holds the entity `portfolio` with every key of the table "Index entity portfolio" in `docs/architecture/designs/portfolio-status/contracts.md`. The schema version reads `1.7`. The key `joins.epic_status` holds the fold state for each counted epic. An epic outside every portfolio keeps its old word.

**Evidence to check:**
- Run `uv run pytest tests/test_build_index_portfolio.py -q`.
- Run `uv run shared/build_index.py --repo <fixture>`. Parse `index.json`. List the keys of the entity, and compare them with the contracts table. Read the schema version. Read `joins.epic_status` for one counted epic and for one epic of another design.

**Scoring:**
- 1.0 = every key is present, the version is 1.7, the counted epics hold the fold words, and the other epics are unchanged.
- 0.5 = the entity is right, but one key is missing or the other epics change.
- 0.0 = the index holds no entity, or the version is not 1.7.

### C2: An invalid portfolio file gives `status: "invalid"`, a warning, and a written index [CRITICAL]

**Must be true:** When a portfolio file is invalid, the build still exits 0 and writes the index. The entity holds `status: "invalid"` and a `reason`, and it holds no counts. The build adds a warning.

**Evidence to check:**
- Break the portfolio file of the fixture, for example with a `name` that differs from the folder. Run the build. Read the exit code, the entity, and the warnings.

**Scoring:**
- 1.0 = exit 0, the entity holds `invalid` and a reason with no counts, and a warning shows.
- 0.5 = the index is written but the warning is missing.
- 0.0 = the build stops, or the entity shows counts.

### C3: Every viewer reader of `joins.epic_status` reads the fold words, and the program board maps each word to one of its three columns [CRITICAL]

**Must be true:** The fold emits eight words: the seven slice states and `merged by pull request`. Each viewer reader of `joins.epic_status` handles all eight. The program board maps each word to one of its three columns. A word that a reader does not know never falls to a wrong column. The Python word list and the viewer word list both equal the list of `contracts.md`.

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_epic_status_words.py -q`.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/board/programStatusWords.test.ts`. Read that the test lists all eight words.
- Run `grep -rn "epic_status\|epicState" plugins/artifact/viewer/src --include=*.ts --include=*.tsx -l`. Each file that holds a word map handles the eight words. The slice record names the list of readers.

**Scoring:**
- 1.0 = both tests pass with all eight words, and each reader file with a word map handles them.
- 0.5 = the tests pass, but one reader that the grep finds is not in the slice record.
- 0.0 = a test fails, or a word has no column.

### C4: A browser shows one state for a counted epic on the program board and on its epic page

**Must be true:** On the program board, a counted epic sits in the column of its fold word. Its epic page shows the same word.

**Evidence to check:**
- Open `#/board`. Read the accessibility tree. Find a counted epic of the fixture and read its column and word.
- Click the card with real pointer input. Read the epic page. The state word equals the word on the board.
- Read the console messages. They hold no error.

**Scoring:**
- 1.0 = the same word on both surfaces, the column fits the word, and the console is clean.
- 0.5 = the words are equal, but the column does not fit the word.
- 0.0 = the words differ, or the page fails to draw.

### C5: A repo with no portfolio file gives the same index as before

**Must be true:** With no portfolio file, the index holds no `portfolio` entity and no change except the schema version. The golden index tests pass.

**Evidence to check:**
- Run `uv run pytest tests/test_build_index_port.py tests/test_build_index_design_tracker.py tests/test_migrate_bundle.py -q`. The only changed assert reads `"1.7"`.
- Run `uv run pytest tests -q -k golden`.

**Scoring:**
- 1.0 = the tests pass, and the one changed assert is the version.
- 0.5 = the tests pass, but more than one assert changed.
- 0.0 = a golden test fails.

## Regression check
- `uv run pytest tests -q` passes.
- `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build` passes, with no skipped test.
- `uv run pytest tests/test_viewer_build.py -q` passes after the build.
- Files outside the slice scope stay unchanged: `tracker.py` operations, every adapter, and the fold rules of slices 4 to 10.

## Out of scope: do not penalise
- The five columns of the scoped board, which slice 17 owns.
- The portfolio page and its link in the top bar, which slices 14 to 16 own.
- The golden entity of the AWAMS-shaped fixture, which slice 20 owns.
- The refresh and report procedures, which slices 12 and 13 own.
