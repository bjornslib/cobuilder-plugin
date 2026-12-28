# Rubric: Slice 4 - The report shows one block for each type

Feature: review-findings-feedback
Epic: review-findings-feedback/E2
Slice goal: `render --into` puts one `section[data-type]` for each type between the marker pair. Each block has three example rows outside a closed list of all rows, and each row has its key and its recommended mark checked. The report loads no other file.
Test command: `uv run pytest tests -q`
Sources: `epic-E2-design.md` (Types and Signatures), `contracts.md` (the HTML of the finding type block), and `03-program-design.md` (`render.py`, `rows.py`, decisions 3, 4, and 9).
Score rule: each criterion has a weight, and the weights sum to 1.0. A CRITICAL criterion below 1.0 blocks acceptance.
`<base>` below is the slice base that the main agent recorded before RED.

## Criteria

### C1 - One block for each type, with its marks [CRITICAL]
**Weight:** 0.20
**Must be true:** The fragment holds one root `div#review-findings` with `data-record` and `data-record-commit`. It holds one `section` for each type of the record, each with `data-type`, `data-family`, and `data-count`. The `data-count` equals the count of findings of that type in the record. The section header shows the count and the count of each judgment value.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_render.py -q`.
- Read the test. It must parse the HTML with `html.parser`, not with a regex or a substring search.
**Scoring:**
- 1.0 - the test parses the HTML and checks the root, each section, and each count.
- 0.5 - the sections and counts pass, but the root attributes or the judgment mix are not checked.
- 0.0 - a type has no section, two sections, or a wrong count.

### C2 - Examples sit outside a closed list of all rows [CRITICAL]
**Weight:** 0.20
**Must be true:** Each section has three example rows outside one `<details>` element, or all rows when the type has fewer than three. The `<details>` element has no `open` attribute. It holds one row for each finding of the type, sorted by judgment and then by key. An example row and its copy in the list share one radio group name. The examples follow decision 9: by judgment, then confidence, then key, with one finding for each path first.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_render.py -q -v` and find the example case and the list case.
- In a Python shell, render a record whose one type has four findings in two paths. Check that the three examples cover both paths.
**Scoring:**
- 1.0 - the counts, the closed state, the shared names, and the path spread all hold.
- 0.5 - the counts and the closed state hold, but the names or the spread do not.
- 0.0 - the list is open, or the examples are inside it, or a row is missing.

### C3 - Each row carries its key and starts at its recommended mark
**Weight:** 0.15
**Must be true:** Each row holds `data-key`, `data-judgment`, `data-recommended`, and `data-file-sha`. Each `data-key` is a key of the record. Each row shows its path, line, message, judgment reason, and recommended mark. Its radio group has the values `fix`, `drop`, and `undecided`. The checked value is the recommended mark: `debt` gives `fix`, `false` and `accepted` give `drop`, and `unjudged` gives `undecided`. The render writes no mark into the record: `mark` stays null.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_render.py -q -v` and find the key case and the radio case.
- Render a record with four findings, one for each judgment value, and read the rows. The checked values must be `fix`, `drop`, `drop`, and `undecided`, each equal to `data-recommended`.
**Scoring:**
- 1.0 - every attribute is present, and each of the four judgment values gives its recommended mark, checked by a test.
- 0.5 - one display field is missing, or one judgment value has no test.
- 0.0 - a group starts at a mark other than its recommended mark, the render writes a mark into the record, or a key is not in the record.

### C4 - The report loads no other file, and the marker pair holds
**Weight:** 0.15
**Must be true:** `render` inlines `page.css`. The fragment holds no `src` attribute and no `href` that names another file. A second render gives the same bytes. A report with no marker pair, or with two, makes `render` exit 1 and the report does not change.
**Evidence to check:**
- Run `uv run pytest tests/test_review_findings_render.py -q -v` and find the four cases.
- Open a rendered report in a browser with the ChromeDevTools MCP tools. Take a snapshot, and read the network requests and the console messages. The page makes no request for another file.
**Scoring:**
- 1.0 - all four cases pass, and the browser shows no other request.
- 0.5 - the tests pass, but no browser check was possible. Record the reason.
- 0.0 - a second render adds a second copy, or a bad report changes.

### C5 - The blocks show in a browser
**Weight:** 0.10
**Must be true:** A rendered report opens in a browser with one block for each type. Each block shows three example rows, and its list stays closed until a click opens it.
**Evidence to check:**
- Open a rendered report with the ChromeDevTools MCP tools. Take a snapshot. Count the blocks, then click one `<summary>` and take a second snapshot.
**Scoring:**
- 1.0 - the blocks show, and the list opens on a click.
- 0.5 - the blocks show, but the click was not tried.
- 0.0 - the blocks do not show.

### C6 - The new code keeps inside the habit limits
**Weight:** 0.10
**Must be true:** `render.py`, `rows.py`, and the CLI each have about 200 lines or fewer. Each function has about 50 lines or fewer, a complexity of 10 or less, and 5 parameters or fewer.
**Evidence to check:**
- Run `wc -l shared/review_findings.py shared/review_findings_lib/render.py shared/review_findings_lib/rows.py shared/review_findings_lib/page.css tests/test_review_findings_render.py`.
- Run `uv run shared/habit_smells.py --repo . --branch <base> --out "$(mktemp -d)"`, and read the groups for these files.
**Scoring:**
- 1.0 - no breach.
- 0.5 - one breach by less than 20 percent.
- 0.0 - a larger breach, or more than one.

### C7 - Standard library only, and no authored file changes
**Weight:** 0.10
**Must be true:** `render.py` and `rows.py` import only the standard library and the package, and they escape text with `html.escape` or an equal standard call. The slice writes no file in `docs/architecture/review/` and changes no score script.
**Evidence to check:**
- Run `grep -hE "^\s*(import|from) " shared/review_findings.py shared/review_findings_lib/*.py | sort -u`, and check each top name against `sys.stdlib_module_names`.
- Run `git diff --stat <base> -- docs/architecture/ plugins/architect/ shared/verify_bundle.py` and `git status --short docs/architecture/review/`.
**Scoring:**
- 1.0 - only standard modules, and no diff.
- 0.0 - a third-party import, a template engine, or a changed file in the list.

## Regression check
- All tests that passed before this slice must still pass, the E1 tests among them.
- Files outside the slice scope must remain unchanged. The scope is the files of slice 4 in `epic-E2-design.md`.

## Out of scope - do not penalise
- The Copy button behaviour, `page.js`, and the text box fallback. Slice 5 owns them.
- The marker pair in the technical report template, and the edit of `SKILL.md`. Slice 6 owns them.
- A note input on a row (decision 12).
- The page size of about 1 MB for 1,000 rows. The engineer accepted it.
