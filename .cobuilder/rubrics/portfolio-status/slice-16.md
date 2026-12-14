# Rubric: Slice 16: The page shows drift, warnings, and the evidence repair steps

Feature: `portfolio-status`
Epic: `portfolio-status/E3`: The portfolio status page
Slice goal: The page lists each drift line with its repair command, each warning, the left members, and the programs in no portfolio. An invalid portfolio shows its reason in place of the counts. A portfolio built with no tracker shows the evidence header and the repair steps.
Test command: `cd plugins/artifact/viewer && npm run typecheck && npm run test && npm run build`
Slice tests: `src/shell/portfolio/PortfolioDrift.test.tsx`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

## Browser setup

1. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status/plugins/artifact/viewer && npm run build`
2. `cd /home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status && uv run shared/migrate_bundle.py --bundle-dir <bundle>`
3. Prepare three indexes, one for each bundle. The first holds a portfolio with two drift lines, two warnings, a left member, and one program in no portfolio. The second holds a portfolio with `status: "invalid"` and a reason. The third holds a portfolio built from the degraded fixture, where `evidence.tracker` is `unreadable`. Use `build_index.py` on fixture repos of `tests/fixtures/portfolio/`, or the hand-written index of `src/data/testSupport/portfolio/`.
4. Serve each bundle with `plugins/artifact/scripts/view_server.py`.

Page: `http://127.0.0.1:62583/active/viewer/index.html#/portfolio/<name>`. Set the window to 1280 by 800. Use the ChromeDevTools MCP tools and real pointer input.

## Criteria

### C1: Each drift line shows what the table says, the derived state, and a copyable repair command [CRITICAL]

**Must be true:** The page lists one line for each entry of `drift[]`. Each line shows `table_says`, `derived`, and the repair command in a `code` span with a copy button. A press on the button copies the command, and a notice reads "Copied". The page has no control that runs the command (interaction-design.md 5.7, 1.2).

**Evidence to check:**
- Open the first bundle. Count the drift lines. The count equals the length of `drift[]`. Read one line for the three parts.
- Press the copy button with real pointer input. Read the notice text and the clipboard through `navigator.clipboard.readText()` in the page.
- Run `cd plugins/artifact/viewer && npx vitest run src/shell/portfolio/PortfolioDrift.test.tsx`.

**Scoring:**
- 1.0 = every line shows the three parts, the copy works, and no control runs a command.
- 0.5 = the lines show, but the copy gives no notice.
- 0.0 = the drift list is missing for an index that holds drift.

### C2: An invalid portfolio shows its reason in place of the counts [CRITICAL]

**Must be true:** For a portfolio with `status: "invalid"`, the page shows the reason. It shows no headline counts, no member table, and no epic rows.

**Evidence to check:**
- Open the second bundle at the address of the invalid portfolio. Read the accessibility tree. The reason shows. Search for the headline words "slices merged". None shows.

**Scoring:**
- 1.0 = the reason shows, and no count or row shows.
- 0.5 = the reason shows beside stale counts.
- 0.0 = the page shows no reason.

### C3: A degraded portfolio shows the evidence header and the repair steps above the headline [CRITICAL]

**Must be true:** When `evidence.tracker` is `unreadable` or `none`, an evidence header shows above the headline. It reads like "Evidence: tracker unreadable (no database)". It lists the repair steps from the entity. With no evidence file, the line reads "Merged pull requests: no evidence file". When the tracker reads `ok`, the repair steps do not show.

**Evidence to check:**
- Open the third bundle. Read the order of the parts in the accessibility tree: the header and the steps come before the headline.
- Open the first bundle, where the tracker reads ok. The repair steps are absent.

**Scoring:**
- 1.0 = the header and the steps show above the headline for a degraded index, and they are absent for an ok index.
- 0.5 = the header shows but the steps are missing, or the steps show for an ok index.
- 0.0 = the degraded page shows no header.

### C4: Warnings, the Left list, and the programs in no portfolio show when they exist and not otherwise

**Must be true:** Each warning of the entity shows. The Left list shows when a member has a `left` value. The list of programs in no portfolio shows when such a program exists. Each part is absent when its source is empty.

**Evidence to check:**
- On the first bundle, read the three parts and compare with `warnings`, the left member, and the programs of the index.
- On a bundle with none of the three, read that none of the three shows.
- Read the matching cases of `PortfolioDrift.test.tsx`.

**Scoring:**
- 1.0 = each part shows with its content, and each part is absent when empty.
- 0.5 = one part shows when empty, or one part is missing when it has content.
- 0.0 = two or more parts are missing or wrong.

### C5: The drift list is absent when no drift exists, and a reload keeps the view

**Must be true:** With `drift[]` empty, the page shows no drift list and no empty heading. A reload of the page address gives the same view.

**Evidence to check:**
- Open a bundle with no drift. Read that the drift heading is absent.
- Reload each bundle address. Read the parts again. They equal the first read.

**Scoring:**
- 1.0 = no drift heading when empty, and the reload keeps the view.
- 0.5 = an empty drift heading shows.
- 0.0 = the reload loses a part.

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
- The pages of slices 14 and 15 work as before.
- Files outside the slice scope stay unchanged: `shared/`, the fold, and the epic page.

## Out of scope: do not penalise
- The drift chip, the mark chips, and the evidence band on the scoped board, which slice 19 owns.
- The link from the page to the scoped board, which slice 19 owns.
- The fold and the report text, which slices 4 to 10 own.
