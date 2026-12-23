# Product: Review findings feedback

Design record: `docs/architecture/designs/review-findings-feedback/`
(ADR-0051). This document comes from its `intent.json` and `goal.json`.

## Problem

A review scan holds about 1,000 findings. The scan of 2026-11-30 found 996
findings in 18 types. The technical report shows one count and the top 10
files for a large group. A reader cannot see what a finding looks like.

Sub agents judged each finding, and the first pass was wrong for most
`explicit-any` findings. A person found the errors by hand. Today the person
has no way to tell the agent which findings are worth a fix before the
backlog step starts. So a wrong judgment can become backlog work.

## Success metric

- In the next review run, a person marks at least one finding of each type
  in one sitting, from the technical report only. The person opens no other
  file.
- The backlog design of that run holds only findings that the person marked
  `fix`. The method: compare the `findings` keys of each epic in the new
  `goal.json` with the `fix` keys of the checked record. The two sets must be
  equal.
- The review score is the same with and without a marks file. A test
  measures this on each change.

## Announcement - the blog post before the feature

The technical review report now shows each finding type as one block. Each
block gives the count, the judgment mix, and three example findings. A closed
list holds every finding of the type, so the page stays short until you open
it. Each row shows the judgment of a sub agent and three choices: fix, drop,
or undecided. The choice that the judgment recommends is already selected,
so you change only the rows you disagree with. Select Copy, paste the result into the chat, and the agent
checks your marks. The backlog lists only your fix findings, and the review
score stays the same.

## Screens

- Finding type block: one block for each finding type in the technical
  review report. It holds a count, a judgment mix, three example rows, and a
  closed list of all rows. Each row has a mark. One Copy button and one text
  box serve the whole page. No mockup is in `mockups/` yet. Gate 2b takes the
  design from the person, as the build skill requires.
