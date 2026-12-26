# Slices: openrig-borrowings

Gate 4a for epics E0 and E1. The rows are in build order. Slice 7 comes second,
because it fixes a hole that exists today. Slice 2 needs slices 1 and 7. Slices 3 and 4 each need the
slice before them. Slice 5 needs slice 2. Slice 6 needs slices 4 and 5. Epics E2
to E7 of the design are in `docs/plans/openrig-borrowings-phase-2/`.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/openrig-borrowings/`.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`openrig-borrowings/E0` - Named grants.** A team lead gets only what you name. | | | | |
| 1 | `openrig-borrowings/E0` | **A name that only the model wrote starts nothing** | A task that names a secret or a repo that your newest message does not name opens no process and reads no vault file. The reply names what is missing. An answer to an item grants no name from the item or from its team lead id. A forwarded Telegram message grants nothing. A secret or repo that you name still reaches the team lead. |  | pending |
| | **`openrig-borrowings/E1` - Team lead state.** Team leads are saved and restored in one way. | | | | |
| 7 | `openrig-borrowings/E1` | **A session file that is a link reads nothing** | A team lead that replaces its session file with a link gets an error. No text of the target reaches a model, the store, or the page. |  | pending |
| 2 | `openrig-borrowings/E1` | **After a restart the team leads are still there** | A host killed and opened on the same store lists each team lead with its newest status and the model chosen at its start. The steer gate knows each one. The same task starts no second team lead. |  | pending |
| 3 | `openrig-borrowings/E1` | **A steer wakes a restored team lead** | A press or a reply after a restart starts Pi on the same session file and work folder, with the same secret names, mirror, and model. No process of the old run survives. The text arrives once. A missing session, or a model that the list does not hold exactly, sends nothing and says why. A host stop ends each Pi cleanly. |  | pending |
| 4 | `openrig-borrowings/E1` | **After a restart, missed work and lost steers are found** | A stop that the store never saw is read and admitted once. A run that was cut off gives the orchestrator one message. A sent steer that the session file does not hold is reported, keeps its record, and can be sent again. A second restart adds nothing. |  | pending |
| 5 | `openrig-borrowings/E1` | **Job files survive a machine restart** | Session files, work folders, and temporary files of each team lead sit in the jobs folder on disk. A team lead sees only its own. The host refuses to start team leads with no jobs folder. |  | pending |
| 6 | `openrig-borrowings/E1` | **The live restart report** | A report from the real machine shows a restarted host restoring a team lead in the middle of a run. It states what Pi did with the cut off tool call, which model it used, how many Pi processes ran, and that a temporary file survived. |  | pending |
