# Architecture: Review findings feedback

Sources: ADR-0051, `contracts.md`, and `intent.json` of the design
`review-findings-feedback`. ADR-0038, ADR-0046, and ADR-0049 set the records
that this feature reads.

## Fit

Three layers change. Each layer keeps its current owner.

- **Scripts in `shared/`.** A new thin CLI, `shared/review_findings.py`,
  runs four commands: `scan`, `join`, `render`, and `gate`. The modules sit in
  the new package `shared/review_findings_lib/`, as `tracker.py` and
  `tracker_port/` do. The CLI and the package have different names, so an
  import of the package never finds the script.
- **The two scan scripts stay as they are.** `shared/habit_smells.py` has 214
  lines, so this feature adds no line to it. `shared/structure_evidence.py`
  also stays the same. Step 11 still runs `habit_smells.py --branch`, because
  the `habit.smells` key of `shared/verify_bundle.py` reads its record.
- **Architect review mode.** Steps 11 and 12 of
  `plugins/architect/skills/architecture/SKILL.md` run the new commands. The
  technical report template gets one marker pair for the finding type blocks.
  "Propose a backlog design" in `references/structure-review.md` reads only
  checked `fix` marks. The founder report keeps the group rule of ADR-0038.

No plugin names a path in another plugin (ADR-0016). The architect plugin
reaches the scripts through its `shared` symlink, as
`${CLAUDE_PLUGIN_ROOT}/shared/review_findings.py`.

`shared/verify_bundle.py` does not change. The joined findings record is not
a bundle key, and no score reads it.

## Endpoints

No HTTP endpoint. The CLI commands are the public surface.

| Command | Reads | Writes |
|---|---|---|
| `scan` | The output of `habit-sensors --all` | `docs/architecture/review/habit-scan-all.json` |
| `join` | A habit record, `structure-findings.json`, and zero or more judgment files | `docs/architecture/review/review-findings.json`, with `mark` null on each finding |
| `render` | The joined findings record and the technical report | The same report, with the finding type blocks between the marker pair |
| `gate` | The joined findings record and one marks file | The checked marks into the record, and one JSON result on stdout |

Each command exits 0 on success and 1 on a failure that it names. A usage
error exits 2. No command writes a judgment or a mark of its own.

## Data

- **New: the joined findings record**, `review-findings.json`. The shape is
  in `contracts.md`. It sits beside `habit-smells.json` and
  `structure-findings.json`, and it replaces neither.
- **New: the marks file**, `review-marks-<date>.json`. The agent saves it
  from the chat. The shape is in `contracts.md`.
- **New: the full-tree habit record**, `habit-scan-all.json`. It holds the
  raw finding groups of `habit-sensors --all`, with the keys `tool`, `scope`,
  `available`, `available_reason`, `run_complete`, and `findings`.
  `available_reason` is null when the tool runs.
- **Read, not changed:** `habit-smells.json`, `structure-findings.json`, and
  `review-findings-2026-11-30.json`. No migration rewrites the old judgment
  file.

## Flow

```
review mode step 11
  habit_smells.py --branch <base>         -> habit-smells.json (unchanged)
  review_findings.py scan                 -> habit-scan-all.json
review mode step 12
  structure_evidence.py --repo            -> structure-findings.json (unchanged)
  review_findings.py join                 -> review-findings.json, judgments unjudged
  sub agents judge the findings in shards -> judgment files
  review_findings.py join --judgments ... -> review-findings.json, judgments set
  review_findings.py render --into <technical report>
person
  reads the blocks, sets marks, selects Copy, pastes the marks file in chat
agent
  saves review-marks-<date>.json
  review_findings.py gate                 -> effective marks in the record
  Propose a backlog design                -> reads only findings with mark fix
```

The score step reads the P0, P1, and P2 counts only. No arrow goes from the
record, a judgment, or a mark to `compute_scores.py`.

## External

- `habit-sensors` on PATH, for the `scan` command. A missing tool gives a
  record with `available: false`, as `habit_smells.py` does. The `scan`
  command writes the record in each case. It exits 1 when `available` or
  `run_complete` is false, because the scan did not do its job.
- `git` on PATH, for the commit and the blob hash of each file.
- The browser clipboard, for the Copy button. The page shows a text box when
  the clipboard refuses the write.
- No environment variable, no webhook, and no network call.
