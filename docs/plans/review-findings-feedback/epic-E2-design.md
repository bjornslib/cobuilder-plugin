# Epic Technical Solution Design: E2 - The finding type block

Feature: review-findings-feedback
Epic ID: E2
Design: `review-findings-feedback`. Decision record: ADR-0051.

## Scope and Intent

The technical report shows one finding type block for each type. A block
holds the count, the judgment mix, three example rows, and a closed list of
all rows. Each row has a mark. The page script builds the marks file, and
review mode writes the blocks into the technical report.

The report stays one self-contained HTML file (`done_when` 2). The founder
report keeps the group rule of ADR-0038. Out of scope: the marks gate, the
backlog step, and any viewer page in `plugins/artifact`.

## Files Touched

- Slice 4: `shared/review_findings_lib/render.py`, `rows.py`, and
  `page.css` (all new), `shared/review_findings.py` (the `render` command),
  `tests/test_review_findings_render.py` (new).
- Slice 5: `shared/review_findings_lib/page.js` (new),
  `tests/test_review_findings_page.py` (new).
- Slice 6: `plugins/architect/skills/architecture/SKILL.md` (steps 11 and
  12),
  `plugins/architect/skills/architecture/references/reports/architecture-review-TECHNICAL-TEMPLATE.html`
  (the "Findings by type" section and its marker pair),
  `tests/test_review_findings_refs.py` (new).

## Types & Signatures

`03-program-design.md` holds the signatures. The HTML marks follow the
table in `contracts.md`:

- One root `<div id="review-findings">` with `data-record` and
  `data-record-commit`. It holds every block, the Copy button, and the text
  box. The text box has the `hidden` attribute until the clipboard refuses.
- One `<section data-type data-family data-count>` for each type. Its
  header gives the count and the count of each judgment value.
- Three example rows outside the `<details>` element. The `<details>`
  element has no `open` attribute, and it holds one row for each finding,
  sorted by judgment and then by key.
- Each row holds `data-key`, `data-judgment`, `data-recommended`, and
  `data-file-sha`. Each row shows its path and line, its message, the
  judgment reason, and the recommended mark. Its radio group has the values
  `fix`, `drop`, and `undecided`, with the recommended mark checked: `debt`
  gives `fix`, `false` and `accepted` give `drop`, and `unjudged` gives
  `undecided`. The page only preselects. The gate reads only the marks file.
- An example row and its copy in the list each have their own radio group,
  with different names, so both show a mark. `page.js` copies a change on one
  to the other. It leaves the text of the recommended mark as `render` wrote
  it. A group holds one selected button, so one shared group cannot show the
  mark in both places.
- `render` reads `page.css` and `page.js` from its own folder and inlines
  both. The fragment holds no `src` attribute and no `href` to another file.
- `page.js` reads the checked radio of each distinct key. It builds
  `{"schema": 1, "record", "record_commit", "marks"}` with one entry for each
  `fix` or `drop` row: `mark` and `file_sha`. It calls
  `navigator.clipboard.writeText`. On a rejection, or with no clipboard, it
  shows the text in the box.

## Slice Decomposition

4. **The report shows one block for each type.** It needs E1 slice 1, for
   a real record.
5. **Copy gives the marks file.** It needs slice 4, because the script reads
   the marks that `render` writes.
6. **Review mode writes the blocks into the technical report.** It needs
   slices 4 and 5, and E1 slice 3 for the scan command. It edits prose that
   steers an agent, so Gate 4c gives it a behavioral rubric and a blind pass.

## Test Plan

- `test_review_findings_render.py` (slice 4): parse the report with
  `html.parser`. Count one section for each type of the record. In each
  section, count three rows outside `<details>`, or all rows when the type
  has fewer than three. Count `data-count` rows inside `<details>`. Check
  that each `data-key` is a key of the record, and that each radio group has
  the recommended mark of its judgment checked, the same value as
  `data-recommended`. Check that no two rows share a radio group name. Check that no `src` or `href` names another file. A
  second render gives the same bytes. A report with no marker pair, or with
  two, exits 1 and does not change.
- `test_review_findings_page.py` (slice 5, with `node` on PATH): run
  `node --check` on `page.js`. Call `buildMarks` with rows of `fix`, `drop`,
  and `undecided`, and check that the result lists only the first two. A
  `fix` row that is still at its preselected mark gives an entry. Call
  `copyText` with a clipboard that rejects, and check that the box gets the
  text and loses `hidden`.
- `test_review_findings_refs.py` (slice 6): each `review_findings.py`
  command that `SKILL.md` names exists in the CLI parser. Each record file
  that `SKILL.md` names is a file that a command writes. The template holds
  the marker pair exactly once. `tests/test_habit_smells_integration.py`
  still passes, because step 11 still runs `habit_smells.py --branch`.
- Blind pass (slice 6): a fresh agent gets the changed `SKILL.md`, the
  template, and a small repo with the two scan records. Its task is to write
  the two reports of steps 11 and 12. The transcript shows the calls of
  `scan`, `join`, and `render --into`, in that order, and a founder report
  with no finding type block.

## Risks & Open Questions

- The clipboard call may fail when the report opens from disk or inside a
  published Artifact (ADR-0051, open). The text box covers both cases.
- About 1,000 rows give a page of about 1 MB. The engineer accepted this
  size. `render` adds no row data to the script, so the script stays small.
- Three examples may not be enough for a person to judge a type. `EXAMPLES`
  is one constant, so a later change is one line.
- The example rule of decision 9 is a choice of this gate, not of the ADR.
- The habit limit for an HTML template is unclear. The template has 624
  lines today, and this epic adds one short section only.
