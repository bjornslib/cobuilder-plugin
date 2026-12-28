# Rubric: Slice 3: A design with an unread stage shows on one card

Feature: `portfolio-status`
Epic: `portfolio-status/E1`: An unreadable tracker degrades the build and never stops it
Slice goal: In a browser on a bundle built with no tracker, the Work drawer and `#/board` each show one card above the stage columns that lists the designs with no stage. No design drops out of view.
Test command: `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `src/shell/workDeck.unread.test.ts`, `src/shell/drawer/DeckUnread.test.tsx`, `src/shell/board/UnreadStage.test.tsx`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

## Browser setup

Run these commands from a shell, in this order. Then open the page.

1. In a scratch folder, copy `tests/fixtures/tracker/stage/repo`. Write a `.cobuilder/tracker.yaml` with `adapter: beads` and a `bd` shim that exits 1. Run `uv run shared/build_index.py --repo <copy>`. The build exits 0.
2. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status/plugins/artifact/viewer && npm run build`
3. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run shared/migrate_bundle.py --bundle-dir <copy>/.cobuilder-architect/self`
4. Serve that bundle with `plugins/artifact/scripts/view_server.py`.

Page: `http://127.0.0.1:62583/active/viewer/index.html`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools to read the accessibility tree and the screenshot. Use real pointer input for each click.

## Criteria

### C1: The Work drawer shows one card that names each unread design [CRITICAL]

**Must be true:** With a bundle that holds designs with `stage: null`, the Work drawer shows one card above the lanes. The card shows the count, the name of each unread design, and one line that names the cause: the tracker could not be read. The lane counts do not include an unread design (epic-E1-design.md "Slice 3, the viewer", interaction-design.md 3.1 and 3.2).

**Evidence to check:**
- Click the Work icon. Read the accessibility tree and the screenshot. One card sits above the lanes. Count the design names on it and compare with the designs of the fixture that have no goal stage.
- Add the lane counts and the card count. The sum equals the count of designs in the index.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/drawer/DeckUnread.test.tsx`.

**Scoring:**
- 1.0 = one card, every unread design named, the cause line present, and the lane counts exclude the unread designs.
- 0.5 = the card shows but it misses one design, or the lane counts include an unread design.
- 0.0 = no card shows, or each unread design draws its own card.

### C2: The program board shows the same card above the stage columns [CRITICAL]

**Must be true:** `#/board` shows the same card model above the stage columns. The count of program cards plus the unread designs equals the count of designs.

**Evidence to check:**
- Open `#/board`. Read the screenshot and the accessibility tree. The card sits above the columns and names each unread design.
- Count the program cards and the unread designs. The sum equals the count of designs in the index.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/board/UnreadStage.test.tsx`.

**Scoring:**
- 1.0 = the card shows above the columns with the right names, and the sum matches.
- 0.5 = the card shows, but the sum is off by one or more designs.
- 0.0 = the board shows no card, or the board fails to draw.

### C3: A null stage never prints "null" and never throws [CRITICAL]

**Must be true:** Every reader of `design.stage` draws a null stage as the words "stage unread". No reader prints "null" or "undefined", and none throws. The readers include the drawer rows, the detail pane, the switcher lists, the gates, the readiness rows, the shipped section, and the design card.

**Evidence to check:**
- On the bundle of the browser setup, open the Work drawer, the detail pane of an unread design, the top bar switcher, and `#/board`. Read the page text on each. Search for "null" and "undefined".
- Read the console messages. They hold no error.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/workDeck.unread.test.ts`, and confirm the test that renders each reader with a null stage.

**Scoring:**
- 1.0 = each surface shows "stage unread", the console is clean, and the test covers every reader.
- 0.5 = the surfaces are clean, but the test covers fewer readers than the design lists.
- 0.0 = any surface prints "null" or "undefined", or the console shows a thrown error.

### C4: A normal index shows no card and reads as before

**Must be true:** An index with no unread design shows no card, in the drawer and on the board. An index built before this change, with no `unread` value, reads as before.

**Evidence to check:**
- Open the viewer on the bundle of the repo itself, which has a readable tracker. The drawer and `#/board` show no card.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/drawer/DeckUnread.test.tsx src/shell/board/UnreadStage.test.tsx`. Read the cases for a normal index.

**Scoring:**
- 1.0 = no card on a normal index, on both surfaces.
- 0.5 = the card shows with a count of 0 on one surface.
- 0.0 = the card shows on a normal index, or an older index fails to draw.

### C5: The repository gates hold and the built viewer is committed

**Must be true:** `npm run typecheck`, `npm run test`, and `npm run build` pass, with no test skipped. The committed `plugins/artifact/viewer/index.html` matches the build.

**Evidence to check:**
- Run the three commands in the viewer folder and print the tails.
- Run `uv run pytest tests/test_viewer_build.py -q` after the build.

**Scoring:**
- 1.0 = all three commands pass, the build test passes, and no test skips.
- 0.5 = the commands pass, but the build test fails because `index.html` is stale.
- 0.0 = any command fails, or a test skips.

## Regression check
- `uv run pytest tests -q` passes.
- The older drawer and board tests pass: `cd plugins/artifact/viewer && npx vitest run src/shell/drawer src/shell/board`.
- Files outside the slice scope stay unchanged: `shared/`, the stage ladder, and the Work drawer lanes.

## Out of scope: do not penalise
- The `unread` value in the index, which slice 2 owns.
- The `store` key of `tracker.py doctor`, which slice 1 owns.
- Any portfolio page, scoped board, or portfolio entity, which slices 11 and 14 to 20 own.
