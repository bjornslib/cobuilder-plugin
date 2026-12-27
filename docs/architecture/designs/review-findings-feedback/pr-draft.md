# envisioned PR: review-findings-feedback

## Summary

The technical review report shows each finding type as one block (ADR-0051). The block holds a count, the judgment mix, three examples, and a closed list of all findings. A person marks each finding fix, drop, or undecided. A gate command checks the marks against a joined findings record, and the backlog step reads only the checked marks. The review score does not change.

## Motivation

The scan of 2026-11-30 found 996 findings. The report shows one count and the top 10 files for a large group, so a reader cannot see what a finding looks like. Sub agents judged each finding, and the first pass was wrong for most `explicit-any` findings. A person must check the judgments before a backlog starts.

## Changes

1. **The review key.** A new module in `shared/review_findings_lib/` gives each habit finding a key. The key holds its type, its path, and a hash of its source line. A suffix `#n` separates equal findings. A structure finding keeps its key from `structure-findings.json`.
2. **The join.** `shared/review_findings.py join` reads the habit record, the structure record, and the judgment files. It reads the judgment shape of 2026-11-30 as input, and writes `judgment.value`. It writes the joined findings record beside the two input records.
3. **The finding type block.** `shared/review_findings.py render` writes one block for each type into the technical report. The block holds the count, the judgment mix, three examples, and a closed list. Each row shows its judgment and a mark. Each row starts at the mark that its judgment recommends: `fix` for `debt`, `drop` for `false` and `accepted`, and `undecided` for `unjudged`.
4. **The page script.** An inline script builds the marks file from each row whose checked mark is `fix` or `drop`, so a preselected row is included, with the file hash of each finding. A Copy button puts it on the clipboard, and a text box shows it when the clipboard refuses.
5. **The marks gate.** `shared/review_findings.py gate` checks a marks file against the record. It parses the file with an `object_pairs_hook`, so a duplicate key fails. On a pass, it writes the effective marks into the record. It reports stale keys, stale file hashes, and a different scan commit.
6. **The review steps.** `SKILL.md` steps 11 and 12 run the join, the judgment pass, and the render. The technical report uses the block, and the founder report keeps the top-10 rule.
7. **The backlog step.** "Propose a backlog design" in `references/structure-review.md` reads only the findings whose checked mark is `fix`.
8. **The template.** The technical report template gains one example finding type block.
9. **The records.** ADR-0051 amends ADR-0038. The glossary gains the review key, the joined findings record, the finding type block, the mark, the marks file, and the marks gate.

## Out of scope

- A change to the review score, or any score that reads a mark or a judgment.
- A write to the tracker, or a new tracker state.
- A fix of a finding. The backlog only lists work.
- A judgment that a script writes.
- A change to the trend rules of maintenance mode.
- A checklist fallback for a page with no JavaScript.

## Open and unverified

- It is not known whether habit-sensors gives the same findings on two runs of one commit, so that the keys match across scans.
- It is not known whether the clipboard call works when the report opens from disk, or when a published Artifact embeds it.
- It is not known whether three examples are enough for a person to judge a type.
- The report proposal states that `habit_smells.py --branch` gives zero findings on the default branch, and that the 996 findings came from `habit-sensors --all`. This design does not settle how step 11 gets a full-tree scan.
- The key of a habit finding with no source line is open until Gate 3.
- The page grows to about 1 MB. The engineer accepts this size. No browser test measured it.

## Test plan

- Join tests: each raw finding appears once, each key is unique, and each judgment value is an allowed value.
- Key tests: two findings with the same message get different keys, and an edited source line makes the old key stale. A key survives a rescan of the same commit.
- Render tests: parse the HTML and find one block for each type, with three rows outside the closed list and the full count inside it. Each `data-key` of a row exists in the record.
- Gate tests: a duplicate key fails, and an unknown key or a changed file hash is stale. A different scan commit warns, and an undecided finding never becomes fix.
- Score test: the score input is the same with and without a marks file.
- Script test: set three marks in the page script, copy the file, and read it with the gate.
- A blind pass: a fresh agent reads the report and a marks file, and writes a backlog that holds only checked fix keys. Keep the transcript.
- `uv run shared/habit_smells.py` on the new files: each file stays inside the habit limits.
