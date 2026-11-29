# Slice plan: Structure tidy step (structure-tidy-step)

One epic holds the whole design, in one pull request. Inside the epic, the row order sets the build order.

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`structure-tidy-step/E1` — Structure tidy step.** Confirmed findings become tidy slices or backlog epics, and a gate holds the next slice. | | | | |
| 1 | `structure-tidy-step/E1` | **Tracer: insert-slice.** A tidy row in a plan becomes a slice record that the next planned slice waits on. | `tracker.py insert-slice` creates the record with `tidy` and its finding keys on the fake adapter and on a real `bd`, blocks it on the row before it, and moves the blocker of the next slice onto it. The files adapter refuses, and `doctor` shows the flag. | — | open |
| 2 | `structure-tidy-step/E1` | add-findings-epic records a set of findings in the standing program. | `tracker.py add-findings-epic` creates one epic and one slice per finding, each with its key, on the fake adapter and on a real `bd`. It refuses a key that an open slice holds, and the files adapter refuses. | — | open |
| 3 | `structure-tidy-step/E1` | The evidence packet says whether each finding is in the scope of the epic. | `structure_evidence.py --epic-base` gives each finding `in_epic_scope`: true for a file that the epic created or changed, or that such a file imports directly, and false otherwise. | — | open |
| 4 | `structure-tidy-step/E1` | Validation drift: a removed or weakened input check is a finding. | A public Python function that loses an `if ...: raise` guard, an `assert`, or an `isinstance` check gives a `validation-drift` finding in the packet, and an unchanged guard gives none. | — | open |
| 5 | `structure-tidy-step/E1` | The structure gate in `verify_gate.py --slice`. | The gate fails on a confirmed key that is neither fixed nor recorded, on an in-scope key in the standing program with no escalated tidy slice, and on a third tidy slice in a row. It passes otherwise. | — | open |
| 6 | `structure-tidy-step/E1` | The loop text runs a tidy slice. | A blind main agent with a passed slice and a confirmed in-scope finding writes the tidy row, runs insert-slice, writes the tidy rubric, and spawns RED and GREEN in tidy mode. It sends an outside finding to add-findings-epic, and escalates at the cap. | — | open |
| 7 | `structure-tidy-step/E1` | The boundary coach message carries a typed rule line. | A GREEN write with a boundary edge gives a coach message with one line of the fields context, kind, target, and why, beside the prose. | — | open |
| 8 | `structure-tidy-step/E1` | The detector check finds missing habit-sensors tools. | `habit_coach.py --check` in a clone with no `node_modules` reports each missing detector and the fix, and the install step offers the fix after confirmation. | — | open |
| 9 | `structure-tidy-step/E1` | Architect review mode sends its debt to the standing program. | A blind review agent with a fixture record writes one epic of debt findings in the standing plan and runs add-findings-epic, after the engineer confirms. | — | open |
| 10 | `structure-tidy-step/E1` | The harder replay compares the tidy work on and off. | The replay record holds, for each condition, the follow-on resolve rate, the tidy slices, and their time and tokens, or it names the step that could not run. | — | open |
