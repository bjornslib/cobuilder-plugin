# Turn confirmed structure findings into tidy slices or backlog items

## What

A confirmed structure finding in code that the current epic created, changed,
or imports gets a tidy slice before the next planned slice. A new tracker
operation inserts the slice and blocks the next one on it. RED and GREEN run
the slice in a tidy mode, and VALIDATE scores it against a fixed tidy rubric.
`verify_gate.py` holds the next slice until each confirmed finding is fixed or
recorded. Each other set of confirmed findings becomes one epic of the standing
program `codebase-quality-and-cohesion`, with one slice per finding. The design also adds a harder replay, a
validation-drift signal, typed boundary rules in the coach, and a detector
check in the install.

## Why

The E5 replay showed that advice alone does not move code. GREEN kept the flat
folder in 15 of 15 slices, because its scope contract forbids a refactor of
earlier slices. On a PASS, nothing reads the Structure block. A fresh clone
also has no `node_modules`, so habit-sensors reports its detectors as missing.

## Scope

- The routing rule, the tidy slice, and the cap of 2 tidy slices in a row.
- Two tracker capabilities, `insert-slice` and `add-findings-epic`. Beads and
  fake implement them, and files refuses them.
- Tidy modes for RED and GREEN, and the tidy rubric template.
- The gate in `verify_gate.py --slice`. ADR-0051 amends ADR-0049.
- The standing program, and the change to architect review mode so that each
  set of its debt findings becomes one epic there.
- Validation drift in `shared/structure/drift.py`.
- The typed rule line in the boundary coach message.
- The detector check in `cobuilder-setup` and in the coach check.
- The harder replay.

## Done when

See `goal.json` `done_when`.

## Not in this change

- A tidy change to code outside the current epic.
- A structure criterion in the score of a behaviour slice.
- A new agent, hook, or hook event.
- Drift signals for languages other than Python.

## Risks

- A tidy slice can hide a behaviour change in a moved test. The tidy rubric
  checks test names and assertion counts.
- The gate can hold a build on a weak finding. Only a confirmed label counts,
  and an epic of the standing program releases the gate. The gate also checks
  the route and the cap of 2 tidy slices in a row.
- Each tidy slice costs a full slice loop. The harder replay measures it.

_Authorship: agent-assisted._
