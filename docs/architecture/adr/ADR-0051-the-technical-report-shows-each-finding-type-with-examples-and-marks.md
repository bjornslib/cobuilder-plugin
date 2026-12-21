---
title: "ADR-0051: the technical report shows each finding type with examples and marks"
status: active
type: architecture
last_verified: 2026-12-21
owner: bjornslib
id: ADR-0051
source_pr: null
name: "the technical report shows each finding type with examples and marks"
state: decided
groups: [workflow, architect, review]
approved_by: ""
problem: "A review scan holds about 1,000 findings. The report shows one count and the top 10 files for a large group. A reader cannot see what a finding looks like, and cannot say which findings are worth a fix."
decision: "The technical report shows each finding type as one block: a count, the judgment mix, three examples, and a closed list of all findings. Each row has a mark: fix, drop, or undecided. Each row starts at the mark that its judgment recommends, and only the marks file that a person copies and pastes sets a mark. A script in shared/ joins the findings, the judgments, and the marks into one record with a stable key for each finding. A page script builds a marks file that the person pastes into the chat. A gate command checks the marks against the record. The backlog step reads only the checked marks, and the score does not change. This amends the group rule of ADR-0038 for the technical report only."
maps_to:
  context: architect
  modules: [shared/review_findings.py, shared/review_findings_lib/, plugins/architect/skills/architecture/SKILL.md, plugins/architect/skills/architecture/references/structure-review.md, plugins/architect/skills/architecture/references/reports/architecture-review-TECHNICAL-TEMPLATE.html]
  rule: "A mark or a judgment never changes the review score. The backlog step reads a mark only after the marks gate checks it against the joined findings record. A script moves findings, judgments, and marks, and it never writes a judgment."
forces:
  - "ADR-0038 caps a large group at one count and the top 10 files, so a reader sees no finding of most groups."
  - "The scan of 2026-11-30 found 996 findings in 18 types. Sub agents judged each one, and the first pass was wrong for most explicit-any findings."
  - "The ids of that scan are positions, so they change on each run. Structure findings already have a stable key (ADR-0049)."
  - "Of the 996 findings, 272 have no message and 186 share one message, so a key from the message fails."
  - "Principle 2 of the repo: Claude and the person write judgment, and scripts move data."
  - "The report is one self-contained HTML file with no server, and the engineer confirmed that the page always runs JavaScript."
  - "habit_smells.py already has more than 200 lines, so new code goes in new files."
alternatives:
  - option: "Checklist files for each type on a pushed branch, read through git diff"
    rejected_because: "The person needs a git edit path, and the page loses the examples and controls. A deleted line reads as a reject by accident."
  - option: "A run folder with a manifest, a message-hash id, and a replay command"
    rejected_because: "272 findings have no message and 186 share one, so the hash fails. The replay needs two scans that nobody has shown to match."
  - option: "The page writes a marks file straight to disk through the browser file-access picker"
    rejected_because: "The picker works in Chromium only and throws in a cross-origin frame. The repo does not use it, and a cloud session cannot read the disk."
  - option: "Checklist files as the only route, with a report page that links to them"
    rejected_because: "The page shows no finding detail, so three examples and an expand control are not met."
  - option: "A checklist file beside the page for use when JavaScript is off"
    rejected_because: "The engineer confirmed that JavaScript always works in the browser, so the fallback adds an input format for no gain."
  - option: "Send the marks through the feedback ledger and the POST /feedback route"
    rejected_because: "The ledger holds comments by anchor with two states. The route needs a running server with write access, and the report is one file with no server."
  - option: "A viewer page in plugins/artifact with live marks"
    rejected_because: "The page crosses the plugin seam, needs a viewer build, and the artifact skill says review reports do not go through it."
delivers:
  capability: "A person reads three examples of each finding type, opens the full list, confirms or changes the recommended mark of each finding (fix, drop, or undecided). The backlog step reads only the marks that the gate checked."
  benefit: "A person checks the judgments of the sub agents before a backlog starts, so a wrong judgment does not become work."
  beneficiary: [developer, reviewer]
  enables: ["A later run keeps a saved judgment for the same key and file hash", "A later design that carries marks across scans"]
provenance: authored
history:
  - { state: decided, date: 2026-12-20, by: engineer, note: "Decided in chat on 2026-12-20. The engineer approved intent.json and assessment.json. The page always runs JavaScript, so the design has no checklist fallback." }
  - { state: decided, date: 2026-12-21, by: engineer, note: "Revised in place, as the record is still a draft with no approval. Each row now starts at the mark that its judgment recommends, so a person confirms the marks instead of setting each one. This replaces the first value undecided for every row. The engineer accepts that the marks file can hold about 1,000 entries. The gate, the joined record, and the score do not change." }
related_decisions:
  - { type: amends, target: ADR-0038 }
  - { type: depends-on, target: ADR-0046 }
  - { type: depends-on, target: ADR-0049 }
  - { type: is-related-to, target: ADR-0035 }
related:
  - "docs/architecture/designs/review-findings-feedback/goal.json"
  - "docs/architecture/designs/review-findings-feedback/contracts.md"
  - "docs/architecture/review/report-proposal-2026-11-30.md"
  - "docs/architecture/contexts/architect/boundary.yaml"
---

# ADR-0051: the technical report shows each finding type with examples and marks

## Context

ADR-0038 added the Mechanical smells section to the review reports. Its group rule says that a group with more than 100 findings shows one count and the top 10 files. ADR-0049 added the Structure section, which lists the top findings by change count with a judgment for each.

These facts come from the scan of 2026-11-30.

- The scan found 996 findings in 18 types: 10 habit types and 8 structure types.
- Sub agents judged each finding: 326 `debt`, 622 `accepted`, and 48 `false`.
- The first judgment pass was wrong for most `explicit-any` findings. A person found the errors by hand.
- The ids of the scan, such as `HC001`, are positions. They change on each run.
- 272 findings have no message, and 186 findings share one message.
- A structure finding has a stable `key` in the structure findings record. A habit finding has none.

A reader of today's report cannot see what a finding looks like. The reader also cannot tell the agent which findings are worth a fix before the backlog step starts. The report proposal of 2026-11-30 sets out three options. Design mode decides here (ADR-0035).

## Options considered

1. **Checklist files on a pushed branch.** Rejected: the person needs a git edit path, and a deleted line reads as a reject.
2. **A run folder with a message-hash id and a replay.** Rejected: the message hash fails on this data. No test shows that two scans match.
3. **A direct disk write from the page.** Rejected: the picker works in Chromium only, and a cloud session cannot read the disk.
4. **Checklist files as the only route.** Rejected: the page shows no finding detail.
5. **A checklist fallback for a page with no JavaScript.** Rejected: the page always runs JavaScript.
6. **The feedback ledger and the POST route.** Rejected: the ledger holds comments, and the report has no server.
7. **A viewer page with live marks.** Rejected: it crosses the plugin seam and needs a viewer build.
8. **A finding type block, a joined record, a marks file, and a gate (chosen).** The report stays one file, and the score stays the same.

## Decision

1. **The joined findings record.** A script in `shared/` joins the habit findings, the structure findings, and the judgments into one record. The record sits beside `habit-smells.json` and `structure-findings.json`, and it does not replace them.
2. **The review key.** Each habit finding gets a key from its type, its path, and a hash of its source line. A suffix `#n` separates equal findings. A structure finding keeps its key from the structure findings record. The key needs no new dependency.
3. **The finding type block.** The technical report shows one block for each finding type. The block holds the count, the judgment mix, three example findings, and a closed list of all findings of the type.
4. **The mark.** Each row shows its judgment and a mark: `fix`, `drop`, or `undecided`. Each radio group starts at the mark that the judgment of its row recommends: `debt` gives `fix`, `false` and `accepted` give `drop`, and `unjudged` gives `undecided`. The row carries this value in `data-recommended` and shows it next to the judgment. The page only preselects. Only the marks file that the person copies and pastes sets a mark.
5. **The marks file.** An inline script in the page builds the marks file. The file lists each row whose checked mark is `fix` or `drop`, with the file hash of each finding. A preselected row is included, so the file can hold about 1,000 entries. The engineer accepts this length. The person copies it and pastes it into the chat.
6. **The marks gate.** A gate command checks the marks file against the record. The gate parses the file with an `object_pairs_hook`, so a duplicate key fails the check. An unknown key is stale. A mark whose file hash differs from the record is stale. A marks file from a different scan commit gives a warning. An `undecided` mark never becomes `fix`.
7. **The backlog step.** "Propose a backlog design" reads only the `fix` marks that the gate checked.
8. **The score.** No score reads a mark or a judgment.
9. **Scripts move data.** The join, render, and gate commands read records and write records and HTML. Sub agents and the person write each judgment and each mark.
10. **File size.** The CLI is `shared/review_findings.py`. The key, the join, the render, and the gate go in separate modules of the package `shared/review_findings_lib/`, as `tracker.py` and `tracker_port/` do. Each file has about 200 lines or fewer, and imports the standard library only.
11. **The old judgments.** The join reads the judgment shape of the scan of 2026-11-30 as input, with `id` and `judgment.judgment`. The new record holds `judgment.value`. No migration rewrites the old file.

Out of scope: a change to the review score, a write to the tracker, and a fix of a finding. A judgment that a script writes and a change to the maintenance trend rules are also out of scope.

## Consequences

- **Positive:** A person sees each finding type, and checks the judgments before a backlog starts.
- **Constraint introduced:** A mark or a judgment never changes the review score. The backlog step reads a mark only after the marks gate checks it against the joined findings record. A script moves findings, judgments, and marks, and it never writes a judgment.
- **Amendment to ADR-0038:** In the technical report, the rule "a large group shows one count and the top 10 files" no longer applies. Each finding type shows a count, three examples, and a closed list of all findings. The founder report keeps the rule of ADR-0038. The count basis and the classification rule of ADR-0038 stay.
- **Negative / accepted:** The page holds about 1,000 rows, so it grows to about 1 MB. A key from the source line breaks when a person edits that line, and the gate reports the mark as stale. One scan needs about 20 sub agents to judge the findings. The repo has one more record beside the two records of today.
- **Open:** It is not known whether habit-sensors gives the same findings on two runs. It is not known whether the clipboard call works from a file or inside a published Artifact. The source of the full-tree scan is not settled. `habit_smells.py --branch` gives zero findings on the default branch, and the 996 findings came from `habit-sensors --all`. This decision does not settle how step 11 gets a full-tree scan.

## Value delivered

- **New capability:** A person reads three examples of each finding type, opens the full list, and marks each finding. The backlog step reads only the checked marks.
- **Benefit:** A wrong judgment of a sub agent does not become backlog work.
- **Beneficiary:** developer, reviewer

## Maps to

Context `architect`, modules `plugins/architect/skills/architecture/SKILL.md` steps 11 and 12, `references/structure-review.md`, and the technical report template. The CLI `shared/review_findings.py` and the package `shared/review_findings_lib/` sit in the context `shared`. See the boundary record's rule and the context canvas.
