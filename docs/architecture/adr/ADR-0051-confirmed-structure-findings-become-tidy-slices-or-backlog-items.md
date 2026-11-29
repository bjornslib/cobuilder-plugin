---
title: "ADR-0051 — confirmed structure findings become tidy slices or backlog items before the next slice"
status: active
type: architecture
last_verified: 2026-11-29
owner: bjornslib
id: ADR-0051
name: "confirmed structure findings become tidy slices or backlog items before the next slice"
state: decided
groups: [workflow, quality]
approved_by: ""
source_pr: null
problem: "Confirmed structure findings reach the slice agents, but no role may act on them. GREEN may not refactor earlier slices, and on a PASS nothing reads the Structure block. The first replay could not show a gain either way."
decision: "A confirmed finding in the scope of the current epic gets a tidy slice before the next planned slice. RED and GREEN run it in a tidy mode, and VALIDATE scores it against a fixed tidy rubric. Each other set of confirmed findings becomes one epic of the standing design codebase-quality-and-cohesion. A gate in verify_gate.py holds the next slice, checks the route, and stops a third tidy slice in a row."
alternatives:
  - option: "Run the tidy as a second pass inside the claim of the slice that passed, with no new row"
    rejected_because: "The engineer wants each tidy as a visible slice with its own score on the Kanban board."
  - option: "Add the tidy row to 04-slices.md and load it with seed-from-files"
    rejected_because: "The seed only creates missing records. The next planned slice keeps its old blocker, so claim-next can start it before the tidy slice."
  - option: "GREEN alone in a tidy mode, with every test fixed"
    rejected_because: "A move of code often moves or renames tests. The engineer chose tidy modes for both RED and GREEN."
  - option: "A fifth agent, implement:tidy"
    rejected_because: "It needs an amendment to ADR-0025, and the coach skips it unless its filter changes. Tidy modes of RED and GREEN reuse both."
  - option: "A Preparer role that fixes only findings in files that the next slice will touch, before its RED"
    rejected_because: "It needs a fifth agent, and a slice row lists no files, so the footprint is a guess."
  - option: "RED of the next slice runs first, and its tests pick the findings to fix"
    rejected_because: "Tests pin a public surface, not files. A move between RED and GREEN also breaks the RED to GREEN hand-off."
  - option: "A fresh witness checks each tidy, with no gate on the next slice"
    rejected_because: "The engineer wants a gate, so that no confirmed finding is dropped in silence."
  - option: "Only the engineer's sign-off on a backlog item releases the gate"
    rejected_because: "The build would wait for the engineer on each deferred finding. The engineer reviews the added items at the end of the work instead."
  - option: "A steward role for each bounded context, with a tidy budget that shrinks as its findings age"
    rejected_because: "It adds many roles, works only where a boundary record exists, and acts at epic close, not before the next slice."
  - option: "A role that reverts each earlier tidy commit after each later slice, to show how long an undo stays free"
    rejected_because: "It measures the safety of a tidy and fixes nothing. It adds a role and many test runs."
  - option: "Keep the backlog designs of architect review mode apart from the standing program"
    rejected_because: "It gives two backlogs for one kind of debt. One program, with design mode deciding on chosen items, keeps ADR-0035."
  - option: "One standing epic, with each backlog finding as a slice under it"
    rejected_because: "The engineer wants one epic for each full set of findings, so each set stays one unit to pick, with slices as the smallest unit of work."
  - option: "A new record kind for a backlog item"
    rejected_because: "The projector, the index, and the board would all need the new kind. Epics and slices already carry the work."
  - option: "Count only imports inside the same bounded context"
    rejected_because: "The engineer counts any code that the epic imports directly, in any context. Contract drift guards shared code that others also use."
  - option: "Report test-name and assertion-count changes in the evidence packet"
    rejected_because: "The engineer kept this as a VALIDATE judgment. The gate owns only the route and the cap."
forces:
  - "The E5 replay: GREEN kept the flat folder in 15 of 15 slices, because its scope contract forbids a refactor of earlier slices."
  - "Beck (Tidy First?) and Fowler keep structure changes apart from behaviour changes."
  - "An agent asked to refactor again and again never stops (arXiv 2610.36346), so a tidy needs a stop rule."
  - "seed-from-files only creates missing records. A row added later does not block the next planned slice."
  - "ADR-0025 names four agents. ADR-0049 keeps each signal as advice until a replay and an engineer decision."
  - "A fresh clone has no node_modules, so habit-sensors reports eslint, knip, jscpd, and ts-morph as missing."
related_decisions:
  - { type: is-related-to, target: ADR-0049 }
  - { type: is-related-to, target: ADR-0025 }
  - { type: is-related-to, target: ADR-0035 }
  - { type: is-related-to, target: ADR-0040 }
  - { type: is-related-to, target: ADR-0048 }
related_concerns: []
history:
  - { state: decided, date: 2026-11-29, by: engineer, note: "Decided in a cloud session. The engineer chose a new slice with a tracker operation, tidy modes for RED and GREEN, a witness plus a gate, and one standing program. The engineer added the habit-sensors detector check. The draft review is pending." }
  - { state: decided, date: 2026-11-29, by: engineer, note: "Draft review round 1 scored 0.63. The engineer chose one epic of the standing program for each set of findings with one slice for each finding, direct imports in the outgoing direction, and a gate that checks the route and the cap. The umbrella context was described." }
  - { state: decided, date: 2026-11-29, by: engineer, note: "Draft review round 2 scored 0.69. The session closed its gaps. The engineer approved the design as one pull request on the current branch." }
maps_to:
  context: implement
  modules: [plugins/implement/skills/build/references/slice-loop.md, plugins/implement/skills/build/workflows/slice-loop.js, plugins/implement/agents/red.md, plugins/implement/agents/green.md, plugins/implement/agents/validate.md, plugins/implement/scripts/verify_gate.py, shared/tracker_port, shared/structure/drift.py, shared/structure-messages.json, plugins/cobuilder-full-lifecycle/skills/cobuilder-setup/SKILL.md, plugins/architect/skills/architecture/references/structure-review.md]
  rule: "Before the next planned slice starts, each confirmed structure finding in code that the epic created, changed, or imports is fixed in a tidy slice or recorded in codebase-quality-and-cohesion. A tidy slice changes no behaviour, and it keeps the test count and the assertion count."
delivers:
  capability: "A confirmed structure finding turns into a scored tidy slice or a backlog item that the engineer reviews, and a harder replay measures the effect."
  benefit: "The code of an epic stays tidy while the epic grows, and no confirmed finding is lost in a report."
  beneficiary: [developer, implement-worker, reviewer]
  enables: ["A scored structure criterion after the harder replay", "Design mode picks items from codebase-quality-and-cohesion"]
related:
  - "docs/architecture/designs/structure-tidy-step/intent.json"
  - "docs/architecture/contexts/implement/boundary.yaml"
  - "docs/architecture/contexts/shared/boundary.yaml"
  - "docs/architecture/contexts/architect/boundary.yaml"
  - "docs/architecture/contexts/cobuilder-full-lifecycle/boundary.yaml"
---

# ADR-0051 — confirmed structure findings become tidy slices or backlog items before the next slice

## Context

ADR-0049 built structure signals. The coach shows some of them to GREEN. VALIDATE labels each finding of a slice `confirmed`, `accepted`, or `dismissed` in a Structure block outside the score.

The E5 replay of 2026-11-14 showed no gain. GREEN saw the crowded-folder advice in 15 of 15 slices and kept the flat folder, because its scope contract forbids a refactor of earlier slices. On a PASS, no step reads the Structure block. The two follow-on tasks passed 12 of 12 in both conditions, so the replay could not show a difference.

The literature review of 2026-11-29 found three points. Beck and Fowler keep a structure change apart from a behaviour change. An agent that refactors again and again does not stop on its own. Long task chains, as in CodeThread and SWE-CI, show the maintenance gap that short replays miss.

## Options considered

1. **Run the tidy as a second pass inside the claim of the slice that passed, with no new row.** Rejected. The engineer wants each tidy as a visible slice with its own score on the Kanban board.
2. **Add the tidy row to 04-slices.md and load it with seed-from-files.** Rejected. The seed only creates missing records. The next planned slice keeps its old blocker, so claim-next can start it before the tidy slice.
3. **GREEN alone in a tidy mode, with every test fixed.** Rejected. A move of code often moves or renames tests. The engineer chose tidy modes for both RED and GREEN.
4. **A fifth agent, implement:tidy.** Rejected. It needs an amendment to ADR-0025, and the coach skips it unless its filter changes. Tidy modes of RED and GREEN reuse both.
5. **A Preparer role that fixes only findings in files that the next slice will touch, before its RED.** Rejected. It needs a fifth agent, and a slice row lists no files, so the footprint is a guess.
6. **RED of the next slice runs first, and its tests pick the findings to fix.** Rejected. Tests pin a public surface, not files. A move between RED and GREEN also breaks the RED to GREEN hand-off.
7. **A fresh witness checks each tidy, with no gate on the next slice.** Rejected. The engineer wants a gate, so that no confirmed finding is dropped in silence.
8. **Only the engineer's sign-off on a backlog item releases the gate.** Rejected. The build would wait for the engineer on each deferred finding. The engineer reviews the added items at the end of the work instead.
9. **A steward role for each bounded context, with a tidy budget that shrinks as its findings age.** Rejected. It adds many roles, works only where a boundary record exists, and acts at epic close, not before the next slice.
10. **A role that reverts each earlier tidy commit after each later slice, to show how long an undo stays free.** Rejected. It measures the safety of a tidy and fixes nothing. It adds a role and many test runs.
11. **Keep the backlog designs of architect review mode apart from the standing program.** Rejected. It gives two backlogs for one kind of debt. One program, with design mode deciding on chosen items, keeps ADR-0035.
12. **One standing epic, with each backlog finding as a slice under it.** Rejected. The engineer wants one epic for each full set of findings, so each set stays one unit to pick, with slices as the smallest unit of work.
13. **A new record kind for a backlog item.** Rejected. The projector, the index, and the board would all need the new kind. Epics and slices already carry the work.
14. **Count only imports inside the same bounded context.** Rejected. The engineer counts any code that the epic imports directly, in any context. Contract drift guards shared code that others also use.
15. **Report test-name and assertion-count changes in the evidence packet.** Rejected. The engineer kept this as a VALIDATE judgment. The gate owns only the route and the cap.
16. **A tidy slice inserted by a tracker operation, run by RED and GREEN in a tidy mode, with a gate (chosen).** See the decision.

## Decision

1. **Routing.** The main agent reads the confirmed findings of each passed slice. A finding is in the scope of the epic when its path is in a file that a slice of the epic created or changed. A file that such a file imports directly is also in scope. Only the outgoing direction counts: code that imports the epic stays out. The range starts at the slice base of the first slice of the epic. `structure_evidence.py` computes the import set, so the route is a script fact. Every other confirmed finding goes to the standing program.
2. **Tidy slice.** The main agent writes a tidy row in `04-slices.md` after slice N, with the next free slice number. It writes a tidy rubric from a fixed template before RED starts. Then it runs `tracker.py insert-slice`. The operation creates the slice record with that number and its finding keys, blocks it on slice N, and moves the blocker of the next planned slice onto it.
3. **Tidy modes.** The spawn message puts RED and GREEN in a tidy mode. RED may move or rename a test, or change an import path. A moved or renamed test keeps its body, and RED may not delete a test or weaken an assertion. GREEN moves code only for the named findings and changes no behaviour. The coach runs for GREEN as before.
4. **Witness.** VALIDATE scores the tidy slice blind against the tidy rubric. The rubric checks four facts. The finding keys are gone. The test count and the assertion count are the same. Contract drift and validation drift read zero. The diff stays inside the finding paths and their tests.
5. **Gate.** `verify_gate.py --slice <N>` fails while a confirmed finding of slice N is neither fixed by a tidy slice nor recorded in the standing program. It also checks the route. An in-scope finding may go to the standing program only when its tidy slice ended with `skip-slice --outcome escalated`, after the engineer chose the backlog. The gate counts the tidy slices in a row and fails at the third, so the main agent must escalate. Only a `confirmed` label counts. This amends ADR-0049: a confirmed finding now holds the next slice, but it still never enters the score of a behaviour slice.
6. **Cap.** At most 2 tidy slices run in a row. Then the main agent escalates to the engineer.
7. **Standing program.** `codebase-quality-and-cohesion` is a design at stage `backlog`. Its first use creates `docs/architecture/designs/codebase-quality-and-cohesion/goal.json` and `docs/plans/codebase-quality-and-cohesion/04-slices.md`. Each full set of confirmed findings becomes one epic. A set is the out-of-scope findings of one slice, or the debt findings of one architect review run. Each finding becomes one slice of that epic, the smallest unit of work.
8. **Findings epic.** The main agent, or architect review mode, writes the epic and its slice rows in the plan file. Then it runs `tracker.py add-findings-epic`, which creates the records with the same ids. A finding key that an open slice already holds is skipped. `regenerate-status-files` keeps the status lines in step. Design mode decides on the epics that the engineer picks (ADR-0035). At the end of the work, the main agent lists each epic that it added.
9. **Capabilities.** `Capabilities` gains two flags, `insert_slice` and `findings_epic`. The beads and fake adapters report true and implement both operations. The files adapter reports false and refuses them, as it refuses every write. The contract test checks each answer, and `shared/tracker-usage.md` documents both operations. The `linear` adapter design must add them (ADR-0048).
10. **Harder replay.** A replay on a seed with reasons to copy code and to cross a boundary runs a chain of slices. Follow-on tasks need changes to earlier code. It records the follow-on resolve rate, and the time and tokens of each tidy slice, with the tidy work on and off.
11. **Validation drift.** The Python drift signal also reports a public function that lost or weakened an input check. Examples are a guard that raises an error, and an `isinstance` check.
12. **Typed boundary rule.** The coach message for a boundary edge carries one fixed line of fields from `boundary.yaml`: the context, the target, the kind (`allowed_dependencies` or `forbidden_dependencies`), and the `why`. The prose message stays beside it.
13. **Detector check.** The install and the coach check test each habit-sensors detector. When one is missing in a clone, they show the fix, such as `npm ci` at the repo root. They run it after the engineer confirms.

These are out of scope: a tidy change to code outside the scope of the epic, a structure criterion in a behaviour score, a new agent or hook, and other languages.

## Consequences

- **Positive:** a confirmed finding becomes a scored move or a reviewed backlog item. The Kanban board shows each tidy slice with its score.
- **Constraint introduced:** before the next planned slice starts, fix each confirmed finding in the scope of the epic in a tidy slice. Or record it in `codebase-quality-and-cohesion`. A tidy slice changes no behaviour, and it keeps the test count and the assertion count. The main agent writes no code.
- **Negative / accepted:** each tidy slice costs a full slice loop. The gate blocks before the harder replay proves a gain. The tidy rubric proves neutrality only as far as the tests pin behaviour. Each tracker adapter must implement two new operations, and the `linear` adapter design must add them.

## Value delivered

- **New capability:** a confirmed structure finding turns into a scored tidy slice or a backlog epic that the engineer reviews. A harder replay measures the effect.
- **Benefit:** the code of an epic stays tidy while the epic grows, and no confirmed finding is lost in a report.
- **Beneficiary:** developer, implement worker, reviewer.

## Maps to

Context `implement` for the slice loop, the agents, and the gate. Context `shared` for the tracker port, the drift signal, and the coach messages. Context `architect` for architect review mode, which adds its debt findings to the standing program. Context `cobuilder-full-lifecycle` for the detector check.
