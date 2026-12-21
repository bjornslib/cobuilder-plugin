# Rubric: Slice 5 - Copy gives the marks file

Feature: review-findings-feedback
Epic: review-findings-feedback/E2
Slice goal: The page script lists only the `fix` and `drop` rows, each with its `file_sha` and the record commit. A refused clipboard shows the file in a text box. The node test passes.
Test command: `uv run pytest tests -q`
Sources: `epic-E2-design.md` (`page.js`), `contracts.md` (the page script, the marks file), and `03-program-design.md` (the `page.js` signatures).
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.
`<base>` below is the slice base that the main agent recorded before RED.

## Criteria

### C1 - The marks file lists only fix and drop rows [CRITICAL]
**Weight:** 0.25
**Must be true:** `buildMarks` gives `{"schema": 1, "record", "record_commit", "marks"}`. `marks` has one entry for each distinct key whose checked mark is `fix` or `drop`. Each entry holds `mark` and `file_sha`. An `undecided` row gives no entry. A row still at its preselected `fix` or `drop` gives an entry. `record_commit` is the `data-record-commit` of the page.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_page.py -q`. The test must run `node`, not skip, in this container.
- Read the test. It must call `buildMarks` with rows of all three marks.
**Scoring:**
- 1.0 - the test runs under node and checks the shape, the two kept marks, the absent `undecided` row, and an entry for a row left at its preselected mark.
- 0.5 - the shape holds, but `file_sha` or `record_commit` is not checked.
- 0.0 - an `undecided` row reaches `marks`, or the test skips.

### C2 - A refused clipboard shows the text box [CRITICAL]
**Weight:** 0.20
**Must be true:** `copyText` calls `navigator.clipboard.writeText` and resolves to `"clipboard"` on success. On a rejection, or with no clipboard, it puts the text in the box, removes `hidden`, and resolves to `"box"`.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_page.py -q -v` and find the reject case and the no-clipboard case.
**Scoring:**
- 1.0 - both cases pass, and each checks the box text and the `hidden` state.
- 0.5 - only the reject case has a test.
- 0.0 - a refusal leaves the box hidden or throws.

### C3 - One mark per key across the example and the list
**Weight:** 0.15
**Must be true:** `readRows` reads the checked radio of each distinct key once. A mark set on an example row shows on its copy in the list, because the two share one group name.
**Evidence to check:**
- Open a report that `render` wrote, in a browser with the ChromeDevTools MCP tools. Set `fix` on an example row, open its list, and take a snapshot. The list row shows `fix`.
- Select Copy, then read the clipboard text or the text box. The key appears once.
**Scoring:**
- 1.0 - the mark shows in both places, and the key appears once.
- 0.5 - no browser check was possible, and a node test covers the distinct keys. Record the reason.
- 0.0 - the key appears twice, or the two rows disagree.

### C4 - The script is valid and stays inline
**Weight:** 0.15
**Must be true:** `node --check` passes on `page.js`. The script exports `buildMarks` and `copyText` only under `module`. `render` inlines it, so the report still loads no other file. The script holds no row data.
**Evidence to check:**
- Run `node --check shared/review_findings_lib/page.js`.
- Run `uv run pytest tests/test_review_findings_render.py -q`.
- Open a rendered report in a browser with the ChromeDevTools MCP tools, and read the console messages. No error shows.
**Scoring:**
- 1.0 - the check passes, the render tests pass, and the console shows no error.
- 0.5 - the checks pass, but the browser check was not possible. Record the reason.
- 0.0 - the syntax check fails, or the page loads `page.js` as a separate file.

### C5 - The new code keeps inside the habit limits
**Weight:** 0.15
**Must be true:** `page.js` and its test each have about 200 lines or fewer. Each function has about 50 lines or fewer, a complexity of 10 or less, and 5 parameters or fewer. The script uses no library and no build step.
**Evidence to check:**
- Run `wc -l shared/review_findings_lib/page.js tests/test_review_findings_page.py`.
- Run `uv run shared/habit_smells.py --repo . --branch <base> --out "$(mktemp -d)"`, and read the groups for these files.
- Grep `page.js` for `require(` and `import `. Neither may appear.
**Scoring:**
- 1.0 - no breach, and no library.
- 0.5 - one breach by less than 20 percent.
- 0.0 - a larger breach, or a library.

### C6 - No score input and no authored file changes
**Weight:** 0.10
**Must be true:** The slice changes no score script and writes no file in `docs/architecture/review/`. The test imports the standard library only.
**Evidence to check:**
- Run `git diff --stat <base> -- docs/architecture/ plugins/architect/ shared/verify_bundle.py` and `git status --short docs/architecture/review/`.
- Read the imports of `tests/test_review_findings_page.py`.
**Scoring:**
- 1.0 - no diff, and only standard imports.
- 0.0 - any file in the list changed.

## Regression check
- All tests that passed before this slice must still pass, the slice 4 render tests among them.
- Files outside the slice scope must remain unchanged. The scope is the files of slice 5 in `epic-E2-design.md`.

## Out of scope - do not penalise
- The round-trip test from `buildMarks` to `gate`. Slice 7 owns it.
- The gate command and the stale rules.
- The edit of `SKILL.md` and the template. Slice 6 owns them.
- A note input on a row (decision 12).
