# Rubric: Slice 17: The scoped board shows every epic in five columns

Feature: `portfolio-status`
Epic: `portfolio-status/E4`: The portfolio Kanban board
Slice goal: `#/board?portfolio=<name>` shows each counted epic as a card in Planned, In progress, Done, Unknown, or Cut, with its member tag. The five columns show also when Unknown or Cut is empty. An unknown portfolio shows the program board with a notice that names the value.
Test command: `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `src/shell/board/portfolioAddress.test.ts`, `src/shell/board/portfolioStatus.test.ts`, `src/shell/board/PortfolioBoard.test.tsx`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

## Browser setup

1. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status/plugins/artifact/viewer && npm run build`
2. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run shared/migrate_bundle.py --bundle-dir <bundle>`
3. Put an index in the bundle that holds one valid portfolio. Its epics must cover the words `planned`, `in progress`, `integrated`, `merged`, and `cut`, and no epic reads `unknown`. Add one invalid portfolio. Use `build_index.py` on a fixture repo of `tests/fixtures/portfolio/`, or the hand-written index of `src/data/testSupport/portfolio/`.
4. Serve the bundle with `plugins/artifact/scripts/view_server.py`.

Page: `http://127.0.0.1:62583/active/viewer/index.html#/board?portfolio=<name>`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools to read the accessibility tree and the screenshot. Use real pointer input for each click.

## Criteria

### C1: The board shows each counted epic as a card in one of five columns, with a member tag [CRITICAL]

**Must be true:** The board shows five columns in this order: Planned, In progress, Done, Unknown, Cut. Each counted epic shows once as a card with its label, its member tag, and its status pill. Cards sit in portfolio order, then epic order (contracts.md "The scoped Kanban board", epic-E4-design.md "The model").

**Evidence to check:**
- Open the address. Read the column heads and their counts in the accessibility tree. Add the counts. The sum equals the count of epics in `entities.portfolio[].epics`.
- Read one card in each filled column. It holds a member tag.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/board/PortfolioBoard.test.tsx`.

**Scoring:**
- 1.0 = five columns in order, one card for each epic, and a member tag on each card.
- 0.5 = the cards show, but one has no member tag or the order of the cards is wrong.
- 0.0 = fewer than five columns show, or an epic is missing or doubled.

### C2: Each word reads in its column, and the raw word stays on the card [CRITICAL]

**Must be true:** `planned` reads Planned. `in progress`, `validated`, and `integrated` read In progress. `merged` and `merged by pull request` read Done. `unknown` reads Unknown. `cut` reads Cut. The raw word stays on the card. A word that the map does not name reads In progress, and the test fails until the map lists it.

**Evidence to check:**
- On the board, find an epic of each word of the fixture. Read its column and the word on the card.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/board/portfolioStatus.test.ts`. Read that the test lists every word of contracts.md "Epic words".
- Read the case of the test for an unmapped word. It fails the list test.

**Scoring:**
- 1.0 = every word reads in its column with its raw word, and the test lists all words.
- 0.5 = the columns are right, but the test misses one word.
- 0.0 = a word reads in a wrong column.

### C3: The five columns show also when Unknown or Cut is empty, and they fit at 1280 by 800 [CRITICAL]

**Must be true:** With no unknown epic, the Unknown column still shows, with the text "No epic is unknown." The Cut column shows "No epic is cut." when it is empty. The five columns fit in a window of 1280 by 800 with no sideways scroll.

**Evidence to check:**
- On the fixture of the setup, read the empty Unknown column and its text.
- Remove the cut epic from a second index. Read the Cut column and its text.
- Read the screenshot at 1280 by 800. Evaluate `document.scrollingElement.scrollWidth` and the board region `scrollWidth`. Neither exceeds its `clientWidth`.

**Scoring:**
- 1.0 = both empty columns show their text, and the five columns fit.
- 0.5 = the empty columns show, but the board scrolls sideways at 1280 by 800.
- 0.0 = an empty column is absent.

### C4: An unknown or an invalid portfolio shows a notice or its reason, and the older keys keep their order

**Must be true:** An unknown `portfolio` value shows the program board with the notice that names the value. An invalid portfolio shows its reason in place of the columns. The key `program` wins over `portfolio`, and `orphans` wins over it. Every older address reads as before.

**Evidence to check:**
- Open `#/board?portfolio=nothing-here`. Read the program board and the notice.
- Open the address of the invalid portfolio. Read the reason and the absence of columns.
- Open `#/board?program=<id>&portfolio=<name>`. The epic board of the program shows.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/board/portfolioAddress.test.ts`.

**Scoring:**
- 1.0 = all four readings match, and the address test passes.
- 0.5 = three readings match.
- 0.0 = an unknown name shows an error or an empty pane.

### C5: A card and the epic page show one state

**Must be true:** The state word on an epic card equals the state word of that epic on its epic page and on the program board. The word comes from `joins.epic_status`.

**Evidence to check:**
- Click the head link of two cards, one In progress and one Done, with real pointer input. Read the state word of each epic page and compare.

**Scoring:**
- 1.0 = the words are equal for both cards.
- 0.0 = a word differs.

### C6: The program board keeps three columns, and every older address round trips

**Must be true:** `#/board` still shows the three program columns of ADR-0050. `defaultHide("portfolio")` is empty, so the scoped board hides no column at first.

**Evidence to check:**
- Open `#/board`. Count the columns.
- Open the scoped address. Read that no column shows as a rail.

**Scoring:**
- 1.0 = three columns on the program board, and five open columns on the scoped board.
- 0.0 = the program board changes its columns.

### C7: The repository gates hold and the built viewer is committed

**Must be true:** `npm run typecheck`, `npm run test`, and `npm run build` pass, with no test skipped. The committed `plugins/artifact/viewer/index.html` matches the build.

**Evidence to check:**
- Run the three commands in the viewer folder. Run `uv run pytest tests/test_viewer_build.py -q`.

**Scoring:**
- 1.0 = all pass, and no test skips.
- 0.5 = the commands pass, but the build test fails.
- 0.0 = any command fails.

## Regression check
- `uv run pytest tests -q` passes.
- The older board tests pass: `cd plugins/artifact/viewer && npx vitest run src/shell/board`.
- Files outside the slice scope stay unchanged: `shared/`, the portfolio page, and the fold.

## Out of scope: do not penalise
- The Cards switch and the slice list, which slice 18 owns.
- The chips, the evidence header, and the `member` key, which slice 19 owns.
- The word map of the three program board columns, which slice 11 owns.
- The AWAMS-shaped fixture and the version bump, which slice 20 owns.
