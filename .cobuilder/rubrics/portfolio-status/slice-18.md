# Rubric: Slice 18: The Cards switch lists every counted slice

Feature: `portfolio-status`
Epic: `portfolio-status/E4`: The portfolio Kanban board
Slice goal: With `cards=slices`, the board lists every counted slice in a column, grouped by epic, with the member tag on the group head. A slice that carries the escalated mark sits in In progress. An epic card expands to its slices.
Test command: `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `src/shell/board/PortfolioSlices.test.tsx`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

## Browser setup

1. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status/plugins/artifact/viewer && npm run build`
2. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run shared/migrate_bundle.py --bundle-dir <bundle>`
3. Put an index in the bundle that holds one valid portfolio with at least two members, a slice that carries the mark `escalated`, and a slice that reads `cut`. Use `build_index.py` on a fixture repo of `tests/fixtures/portfolio/`, or the hand-written index of `src/data/testSupport/portfolio/`.
4. Serve the bundle with `plugins/artifact/scripts/view_server.py`.

Page: `http://127.0.0.1:62583/active/viewer/index.html#/board?portfolio=<name>`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools to read the accessibility tree and the screenshot. Use real pointer input for each click.

## Criteria

### C1: Every counted slice shows once, grouped by epic, with the member tag on the group head [CRITICAL]

**Must be true:** With `cards=slices`, each column lists the slices of that column, grouped by epic. Each group head shows the epic and the member tag. Each counted slice shows exactly once. The shown count equals the slice count of the entity (interaction-design.md 5.5, epic-E4-design.md "Slice decomposition").

**Evidence to check:**
- Press the Cards switch with real pointer input. Read the address: it holds `cards=slices`.
- Read each column in the accessibility tree. List the slice ids. No id shows twice. The total equals the length of `slices[]` of the entity.
- Read one group head. It holds the epic label and the member tag.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/board/PortfolioSlices.test.tsx`.

**Scoring:**
- 1.0 = each slice shows once, the groups follow the epics, the tags show, and the total equals the entity.
- 0.5 = the slices show, but one group head has no member tag, or the total is off by one.
- 0.0 = the switch changes nothing, or slices show twice.

### C2: A slice with the mark `escalated` sits in In progress [CRITICAL]

**Must be true:** A slice whose marks hold `escalated` shows in In progress, whatever its state word. A slice that reads `cut` shows in Cut. The slice map follows the table of epic-E4-design.md "The columns and the words".

**Evidence to check:**
- Find the escalated slice of the fixture on the board. Read its column.
- Find the cut slice. Read its column.
- Read the escalated case in `PortfolioSlices.test.tsx`.

**Scoring:**
- 1.0 = the escalated slice sits in In progress, and the cut slice sits in Cut.
- 0.5 = the escalated slice sits in In progress, but the cut slice sits elsewhere.
- 0.0 = the escalated slice sits in another column.

### C3: An epic card expands to its slices and collapses again [CRITICAL]

**Must be true:** On the epic cards (`cards=epics`), the slice list is collapsed by default. A press on the pips toggle expands the list and sets `aria-expanded="true"`. A second press collapses it.

**Evidence to check:**
- Open the address with no `cards` key. Read `aria-expanded` of one pips toggle: false.
- Press the toggle. Read the slice list and the value: true. Press again: false.

**Scoring:**
- 1.0 = collapsed by default, and the toggle works both ways with the right `aria-expanded`.
- 0.5 = the list expands, but `aria-expanded` is not set.
- 0.0 = the toggle does nothing.

### C4: The switch is part of the address, and a reload keeps it

**Must be true:** A press on the Cards switch writes `cards=slices`. A reload of that address gives the same view. A press back returns to the epic cards. An older address with no `cards` key shows epic cards.

**Evidence to check:**
- Press the switch, then reload. Read that the slices still show.
- Press the browser back button. The epic cards show.
- Open `#/board?portfolio=<name>` fresh. The epic cards show.

**Scoring:**
- 1.0 = all three readings match.
- 0.5 = the reload keeps the view, but back does not restore the epic cards.
- 0.0 = the reload loses the view.

### C5: The slice view reads the entity and computes nothing

**Must be true:** The state word of each slice equals the `state` of that slice in the entity. The board derives no word.

**Evidence to check:**
- Compare the word of three slices on the board with the `state` of the same slices in `index.json`.

**Scoring:**
- 1.0 = all three equal.
- 0.0 = a word differs.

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
- The five columns of slice 17 and the older board tests work as before: `cd plugins/artifact/viewer && npx vitest run src/shell/board`.
- Files outside the slice scope stay unchanged: `shared/`, the portfolio page, and the fold.

## Out of scope: do not penalise
- The mark chips, the evidence band, and the `member` key, which slice 19 owns.
- The link from the portfolio page to the board, which slice 19 owns.
- The AWAMS-shaped fixture, which slice 20 owns.
