# Rubric: Slice 19: Chips, the evidence header, and the member filter

Feature: `portfolio-status`
Epic: `portfolio-status/E4`: The portfolio Kanban board
Slice goal: Each card shows a chip for each mark, and the drift chip holds its repair command. The header shows the evidence line and the count of warnings. The key `member` narrows the board to one member. The portfolio page links to the scoped board.
Test command: `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `src/shell/board/PortfolioChips.test.tsx`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

## Browser setup

1. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status/plugins/artifact/viewer && npm run build`
2. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run shared/migrate_bundle.py --bundle-dir <bundle>`
3. Put an index in the bundle with one valid portfolio of three members. Its epics and slices must carry all six marks: `table drift`, `tracker unreadable`, `closed early`, `partial merge`, `integrated`, and `escalated`. It must hold two warnings. Keep a second index where `evidence.tracker` is `unreadable`. Use `build_index.py` on fixture repos of `tests/fixtures/portfolio/`, or the hand-written index of `src/data/testSupport/portfolio/`.
4. Serve the bundle with `plugins/artifact/scripts/view_server.py`.

Page: `http://127.0.0.1:62583/active/viewer/index.html#/portfolio/<name>`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools to read the accessibility tree and the screenshot. Use real pointer input for each click.

## Criteria

### C1: Each mark shows as a text chip, and the drift chip holds a copyable repair command [CRITICAL]

**Must be true:** A card shows one chip for each of its marks, in text. The six chip texts are `table drift`, `tracker unreadable`, `closed early`, `partial merge`, `integrated`, and `escalated`. The drift chip holds the repair command in a `code` span with a copy button. A press on the button copies the command and shows the notice "Copied" (contracts.md "The scoped Kanban board", interaction-design.md 8.3).

**Evidence to check:**
- Open the scoped board. Find one card for each mark and read its chips in the accessibility tree.
- Press the copy button of the drift chip. Read the notice, and read the clipboard through `navigator.clipboard.readText()`.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/board/PortfolioChips.test.tsx`.

**Scoring:**
- 1.0 = all six chips show as text, and the copy puts the repair command on the clipboard.
- 0.5 = the chips show, but the drift chip holds no command or no copy button.
- 0.0 = a mark shows as a colour only, or no chip shows.

### C2: The header shows the evidence line and the count of warnings [CRITICAL]

**Must be true:** The header shows the evidence line, for example "Evidence: tracker ok. Merged pull requests: file dated 2026-12-14", and the count of warnings. For an unreadable tracker, the line reads "Evidence: tracker unreadable (no database)", and the repair steps show below it. With no evidence file, the line reads "Merged pull requests: no evidence file".

**Evidence to check:**
- Read the header on the first bundle. The count of warnings equals the length of `warnings[]`.
- Open the second bundle. Read the line and the repair steps.

**Scoring:**
- 1.0 = the line and the count show on both bundles, and the steps show for the degraded one.
- 0.5 = the line shows, but the count of warnings is missing.
- 0.0 = the header shows no evidence line.

### C3: The `member` key narrows the cards and the counts [CRITICAL]

**Must be true:** The address `#/board?portfolio=<name>&member=<program>` shows the cards of that member only, and the header counts follow. An unknown member shows the full board with a notice that names the value. The address writes the keys in this order: `portfolio`, `member`, `q`, `sort`, `cards`, `hide`.

**Evidence to check:**
- Open the address with one member. Read that each card holds that member tag. The header counts equal the counts of that member.
- Open the address with `member=nothing-here`. Read the full board and the notice.
- Press a member link on the portfolio page. Read the address.
- Run the matching cases of `PortfolioChips.test.tsx` and `portfolioAddress.test.ts`.

**Scoring:**
- 1.0 = the narrowing, the counts, the notice, and the key order all match.
- 0.5 = the narrowing works, but the counts do not follow, or the notice is missing.
- 0.0 = the key does nothing.

### C4: The portfolio page links to the scoped board

**Must be true:** The portfolio page holds a link to `#/board?portfolio=<name>`, and each member holds a link that adds `member=<program>`. A portfolio with `status: "invalid"` shows no board link.

**Evidence to check:**
- Click the board link on the page with real pointer input. Read the address and the five columns.
- Click a member link. Read the address and the narrowed board.
- Open the invalid portfolio. Read that no board link shows.

**Scoring:**
- 1.0 = both links work, and the invalid portfolio shows none.
- 0.5 = the board link works, but the member links are missing.
- 0.0 = the page has no link.

### C5: Find matches the epic id, the title, the member, and the slice titles

**Must be true:** Text in the Find field narrows the cards by the epic id, the title, the member, and the slice titles. The address keeps `q`. With no match, the board shows its no-match sentence and the Clear control.

**Evidence to check:**
- Type a member name. Read that only cards of that member remain.
- Type a word of one slice title. The epic card of that slice remains.
- Type a word that matches nothing. Read the sentence and the Clear control. Press Clear.

**Scoring:**
- 1.0 = all four fields match, and the no-match state shows.
- 0.5 = three fields match.
- 0.0 = Find ignores the portfolio cards.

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
- The slices 17 and 18 views and the older board tests work as before: `cd plugins/artifact/viewer && npx vitest run src/shell/board src/shell/portfolio`.
- Files outside the slice scope stay unchanged: `shared/` and the fold.

## Out of scope: do not penalise
- The five columns and the slice grouping, which slices 17 and 18 own.
- The drift list on the page, which slice 16 owns.
- The AWAMS-shaped fixture and the version bump, which slice 20 owns.
