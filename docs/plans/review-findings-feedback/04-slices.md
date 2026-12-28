# Slice plan: Review findings feedback

Gate 4a. Three epics carry eight slices. Each slice ends in a state that a
test or a reader can see. The table groups the slices under the epic of
`goal.json` that owns them, and the build order is the table order.

Test command: `uv run pytest tests -q`

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`review-findings-feedback/E1` - The joined findings record.** The shared/ scripts give each finding a review key and join the findings, the judgments, and the marks into one record. | | | | |
| 1 | `review-findings-feedback/E1` | Tracer bullet: join writes the record with review keys | `review_findings.py join` on a temporary repo writes `review-findings.json`. Each finding appears once with a unique key, `mark` null, and `unjudged`. A second join of one commit gives the same keys and `file_sha` values | 1 (attempt 3) | done |
| 2 | `review-findings-feedback/E1` | Judgment files join by review key | `join --judgments` reads the 2026-11-30 shape and a keyed shape. Each matched finding holds `judgment.value`. A bad value or a repeated key exits 1, and an unmatched judgment is listed | 1 (attempt 1) | done |
| 3 | `review-findings-feedback/E1` | A full-tree scan feeds the join | `review_findings.py scan` writes `habit-scan-all.json` from `habit-sensors --all`, with `available` and `run_complete`. A missing tool or an incomplete run writes the record and exits 1. `join` reads that file as its habit source. Depends on decision 1 of `03-program-design.md` | 1 (attempt 2) | done |
| | **`review-findings-feedback/E2` - The finding type block.** The report shows one block for each finding type, and the page script builds the marks file. | | | | |
| 4 | `review-findings-feedback/E2` | The report shows one block for each type | `render --into` puts one `section[data-type]` for each type between the marker pair. Each block has three example rows outside a closed list of all rows, and each row has its key and its recommended mark checked. The report loads no other file | 1 (attempt 2) | done |
| 5 | `review-findings-feedback/E2` | Copy gives the marks file | The page script lists only the `fix` and `drop` rows, each with its `file_sha` and the record commit. A refused clipboard shows the file in a text box. The node test passes | 1 (attempt 2) | done |
| 6 | `review-findings-feedback/E2` | Review mode writes the blocks into the technical report | Steps 11 and 12 run `scan`, `join`, and `render`. The template holds the marker pair once. A blind agent writes the blocks into the technical report and keeps the top-10 rule in the founder report | 1 (attempt 3) | done |
| | **`review-findings-feedback/E3` - The marks gate and the backlog step.** A gate command checks a marks file against the record, and the backlog step reads only the checked marks. | | | | |
| 7 | `review-findings-feedback/E3` | The marks gate checks a marks file | `review_findings.py gate` fails on a repeated key or a bad value, and the record stays the same. An unknown key or a changed `file_sha` goes in `stale`. A different commit warns. The score output is the same with and without marks | 1 (attempt 1) | done |
| 8 | `review-findings-feedback/E3` | The backlog step reads only checked fix marks | Step 12 and "Propose a backlog design" run `gate` before the backlog. A blind agent, given a report and a marks file, writes a backlog whose finding keys equal the checked `fix` keys | 1 (attempt 2) | done |

## Slices that edit prose that steers an agent

Slices 6 and 8 edit `plugins/architect/skills/architecture/SKILL.md`. Slice
6 also edits the technical report template, and slice 8 also edits
`references/structure-review.md`. Gate 4c writes a behavioral rubric for
each of the two slices, and each slice gets one blind pass with a kept
transcript. Each of the two slices also has a reference test for the
commands and the file names that the prose holds.

## Notes

- Slice 3 waits for the answer to decision 1. When the answer is no, the
  slice changes before RED starts.
- The round-trip test belongs to slice 7. That test builds a marks file
  with the page script of slice 5 and reads it with `gate`. So slice 5 has
  no test that needs a later slice.
