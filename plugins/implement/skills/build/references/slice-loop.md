---
title: "The Red-Green-Validate Slice Loop"
status: active
type: reference
---

# The slice loop

One slice uses three roles and one gate. The roles must execute as separate
agents with separate contexts. An agent that writes an implementation cannot
judge it objectively.

The main agent is the orchestrator. For each slice, it spawns the three agents by agent type, in this order: `implement:red`, `implement:green`, and `implement:validate`. It never writes the code or the tests of a slice, even for a small slice. An agent that writes the code cannot judge it. A skipped VALIDATE leaves no attempt file, so the slice cannot close.

```
RED       write failing tests that define the slice contract
   ↓
GREEN     minimal implementation to make tests pass   ←──┐
   ↓                                                     │ feedback file
VALIDATE  independent scoring against the blind rubric ──┘
   ↓
score >= 0.90                → accept, next slice
score <  0.90, attempt < 3   → back to GREEN with the feedback
score <  0.90, attempt >= 3  → escalate: accept with reservations, record
                               the gap, move on
```

The loop passes its accept threshold and attempt limit to VALIDATE, and the values above are the defaults.

The beads adapter can model the three steps as a formula, in `shared/tracker_port/formulas/slice-loop.toml`. Each failed attempt is a child of the slice.

The escalation branch keeps the loop finite. Without this rule, a stuck slice
blocks all following work.

---

## State files

The loop coordinates through files on disk rather than conversation. This design
survives context compactions, lost sessions, or changes in harness:

```
.cobuilder/rubrics/<slug>/slice-N.md                  the blind rubric (input)
.cobuilder/rubrics/<slug>/evidence/
    slice-N-attempt-M.md                              validator findings (output)
    slice-N-feedback.md                               guidance for the next GREEN
    slice-N-packet.json                               evidence packet of the slice diff
docs/plans/<slug>/00-status.md                        scores and checkmarks
```

`slice-N-feedback.md` is append-only within a slice. Delete it when the slice is
accepted. The header count in this file determines the attempt number.

---

## Slice base

Before RED starts, record the slice base. Run `git rev-parse HEAD` in the repo. Keep the full sha for the VALIDATE spawn message. Without this base, the script uses the merge-base with the default branch, and that diff holds the earlier slices too.

Record the epic base once for each epic. It is the slice base of the first slice of the epic. Record it before RED of that slice. Give it to VALIDATE in the spawn message of every slice of the epic.

---

## Role 1 — RED

Spawn a subagent. Give it the slice description, the program design, the
epic technical solution design, and the interaction design with its UI
specification. **Do not give it the rubric.**

RED reads `03-program-design.md`, the epic design, the interaction design, and
`ui-spec.jsonc`. A front-end slice derives its failing contract from all four.

**Before spawning, check the epic design document exists.** An epic that
carries more than one slice needed an approved Gate 4b design
(`docs/plans/<slug>/epic-<epic-id>-design.md`). If the slice's epic carries
more than one slice and that file is absent, stop the slice and report the
missing file. Do not fall back to `03-program-design.md` for that case —
that silent fallback is what let six epics ship with no Gate 4b design in
the `cobuilder-family` feature.
`plugins/implement/scripts/verify_gate.py` checks this before
implementation starts (see SKILL.md, Gate 4c). A single-slice epic never
needed a design, and falls through to `03-program-design.md` on purpose.

Spawn RED with the Agent tool, `subagent_type: "implement:red"`. The spawn
message must carry the slug, the slice number and name, the epic id, and
the exact test command. RED's own body (`plugins/implement/agents/red.md`)
holds the scope contract, the blind rule, the read-first list — including
`interaction-design.md` and `ui-spec.jsonc` for a front-end slice — the
steps, and the report format.

**Check the work of RED before proceeding.** Run the suite yourself. Confirm the
new tests fail on assertions.

---

## Role 2 — GREEN

Spawn GREEN with the Agent tool, `subagent_type: "implement:green"`. **Do not
give it the rubric.** The spawn message must carry the slug, the slice
number and name, the epic id, the exact test command, and RED's test file
paths. On a retry attempt (attempt > 1), the message must also say this is
a retry and point to the feedback file. GREEN's own body
(`plugins/implement/agents/green.md`) holds the scope contract, the blind
rule, the read-first list, the steps, and the report format.

---

## Role 3 — VALIDATE

Spawn VALIDATE with the Agent tool, `subagent_type: "implement:validate"`, as
a fresh subagent that saw neither the RED reasoning nor the GREEN reasoning.
**This role is the only role that reads the rubric.** The spawn message
must carry the slug, the slice number and name, and the exact test command.
VALIDATE's own body (`plugins/implement/agents/validate.md`) holds the
scope contract, the frontend/browser step, the false-pass checks, the
scoring guide, the evidence file format, and the verdict rules. That step
requires opening a frontend slice in a real browser: a component test that
calls `.click()` is not that check.

The VALIDATE spawn message also carries these structure values:

- the script path, `${CLAUDE_PLUGIN_ROOT}/shared/structure_evidence.py`,
- the slice base, as `--base <slice base>`,
- the epic base, as `--epic-base <epic base>`, when the epic base is recorded,
- the packet path, as `--out .cobuilder/rubrics/<slug>/evidence/slice-<N>-packet.json`,
- the path of `${CLAUDE_PLUGIN_ROOT}/skills/build/references/structure-judgment.md`.

Spawn VALIDATE and VOCABULARY in parallel, not one after the other. VALIDATE
uses `subagent_type: "implement:validate"`, and VOCABULARY uses
`subagent_type: "implement:vocabulary"`. The VOCABULARY spawn message carries
the slug, the slice number, the exact diff command, and the packet path,
`.cobuilder/rubrics/<slug>/evidence/slice-<N>-packet.json`. When the packet
exists, VOCABULARY reads it, and it works from the diff alone when it does
not. Its own body (`plugins/implement/agents/vocabulary.md`) holds the finding
tags and the evidence-file format. Running both agents in parallel costs no
extra wall time, because neither waits for the other's report.

**The vocabulary verdict is a separate axis, not part of the score.** A
`CLEAN` or `FINDINGS` verdict never enters `overall_score`, and it never
turns a PASS into a FAIL by itself. A `FINDINGS` verdict routes through the
gap decision tree in `validation-scoring.md`, the same way any criterion
gap below 1.0 does: judge whether the finding blocks the slice or can wait.
On a VALIDATE `FAIL`, pass the vocabulary findings to the next GREEN
attempt alongside VALIDATE's own feedback, so a naming mistake gets fixed
in the same retry as everything else.

---

## Workflow state calls

Every call has the form `uv run "${CLAUDE_PLUGIN_ROOT}/shared/tracker.py" <operation> args`. Below, `tracker.py` stands for that full call. Before RED starts, claim the next slice. To work a named slice, use `claim-slice <id> <claimant>` instead.

```
tracker.py claim-next <claimant> [--under <epic or program>]
tracker.py record-attempt <id> <score> --note <text>
tracker.py set-slice-state <id> closed --score <score> --attempts <n>
tracker.py escalate <id> <score> <reason>
tracker.py regenerate-status-files <program> --plans-dir <dir>
```

Run `record-attempt` after each failed attempt. Run `set-slice-state` and then `regenerate-status-files` after a pass. Run `escalate` after an escalation.

After every call that changes a slice, an epic, or a program, rebuild the index with `uv run "${CLAUDE_PLUGIN_ROOT}/shared/build_index.py"`. The viewer reads the committed `data/index.json`, so it shows the old state until you rebuild. The rebuild takes about 30 seconds. Run it once at the end of a pass, an escalation, or a skip, and commit the new index with the slice.

Branch on the exit code only, and never parse the message. [shared/tracker-usage.md](../../../../../shared/tracker-usage.md) lists every operation, and its Failure and refusal section lists the exit codes.

## Handling the verdict

| Verdict | Action |
|---|---|
| **PASS** | Run the agent-use check: `uv run "${CLAUDE_PLUGIN_ROOT}/scripts/verify_gate.py" --plan docs/plans/<slug> --slice <N>`. When it prints a reason and exits 1, do not close the slice. Spawn the missing agent or fix the attempt file first, then run the check again. Delete `slice-<N>-feedback.md`. Run `set-slice-state <id> closed --score <score> --attempts <n>`, then `regenerate-status-files <program> --plans-dir <dir>`, then rebuild the index. These calls record the score and the epic status. **Store the slice note** (see "Slice note to project memory" below). Prove the slice works to the user with a test or demo. Ask whether to continue or adjust direction. |
| **FAIL** | Run `record-attempt <id> <score> --note <text>`. Re-run GREEN with the feedback file. Do not re-run RED because the contract did not change. |
| **ESCALATION** | Do not loop again. Run the agent-use check, as in the PASS row. Then run `escalate <id> <score> <reason>`. Then run `regenerate-status-files <program> --plans-dir <dir>` and rebuild the index. Discuss with the user. See the gap decision tree in `validation-scoring.md`. When the engineer decides to move on, run `tracker.py skip-slice <id> --reason <text> --outcome escalated`, then rebuild the index again. For a delayed slice, use `--outcome skipped`. Closing the slice unblocks the later slices. |

The agent-use check reads the newest attempt file of VALIDATE for the slice. It cannot see a main agent that wrote the code and then spawned only VALIDATE. It also cannot see a skipped RED or GREEN while VALIDATE still runs. This known gap means the check does not replace the rule that the main agent spawns all three agents.

## Tidy route after a PASS

Run the tidy route after a PASS, before the next planned slice starts. It reads the confirmed items of the Structure block in the newest attempt file of slice N. Each confirmed item has a `Key:` line and a `Scope:` line, as section 1 of [structure-judgment.md](structure-judgment.md) sets. An item with `Scope: epic` gets a tidy slice. An item with `Scope: outside` goes to the standing program. Accepted and dismissed items get no route.

### Epic findings get a tidy slice

1. Write one tidy row in `04-slices.md` after the row of slice N. Use the next free slice number, T. Copy the column layout of the rows above it.
2. Write the tidy rubric by the template in [tidy-rubric.md](tidy-rubric.md). Record the baseline test count and assertion count before RED starts.
3. Run `tracker.py insert-slice <slug>/<T> --plans-dir docs/plans --finding-key <key>` for the finding keys. Repeat `--finding-key` for each key. The row of slice T must exist first.
4. Spawn RED with `subagent_type: "implement:red"`, then GREEN with `subagent_type: "implement:green"`. Each spawn message says `tidy mode`, and it names the finding keys and the finding paths.
5. Spawn VALIDATE as in Role 3. Its rubric is the tidy rubric of slice T.
6. Before you close slice T, run `uv run "${CLAUDE_PLUGIN_ROOT}/scripts/verify_gate.py" --plan docs/plans/<slug> --slice <T>`. The check holds the structure gate, so it applies to a tidy slice too.

### Outside findings go to the standing program

The standing program is `codebase-quality-and-cohesion`. It stays at stage `backlog`. An outside item needs no tidy slice, so the loop continues with the next planned slice.

1. Run `tracker.py set-program-stage codebase-quality-and-cohesion backlog --plans-dir docs/plans`. A repeat call changes nothing. On the first use, the design record `docs/architecture/designs/codebase-quality-and-cohesion/goal.json` also needs to exist (ADR-0051, decision 7).
2. Write one epic header row and one slice row for each finding in `docs/plans/codebase-quality-and-cohesion/04-slices.md`. Give the epic the next free id, `E<k>`. The number of each slice row is its finding number.
3. Run `tracker.py add-findings-epic codebase-quality-and-cohesion/E<k> --plans-dir docs/plans --finding <n>=<key>`. Repeat `--finding` for each finding.
4. At the end of the work, list each epic that you added to the engineer.

### Cap and escalation

- After two tidy slices in a row, escalate to the engineer. Do not start a third tidy slice. The gate fails at the third.
- An epic finding goes to the standing program only after its tidy slice ended escalated. Run `tracker.py skip-slice <slug>/<T> --reason <text> --outcome escalated`. Then the engineer chooses the backlog, and you use the outside route for that finding.
- The scripted loop has no tidy mode. Run a tidy slice in manual mode.

## Handling suggestions

RED and GREEN can add items to `suggestions`: a spec change, a test change, or
a question. They do not stop for an answer. The workflow returns the items for
each slice. Decide each item at the slice boundary, before the verdict action
above.

1. Read the item and its evidence. Check the evidence against the code and
   the plan documents.
2. If you are certain, decide alone:
   - Reject the item, or answer the question, and record why in the slice note.
   - Accept a spec change. Edit the plan document, and record the change in
     the slice note.
   - Accept a test change. Edit the plan document so that it states the
     corrected behaviour.
3. If you are uncertain, ask the user. Show the item, its evidence, and your
   recommendation. Uncertain means one of these:
   - The evidence does not settle the item.
   - The change alters scope, a product decision, or an approved gate document.
   - The change affects a slice that already passed.
4. If an accepted item changes what the slice must do, run the slice again
   from RED. This covers a change to its tests or its rubric criteria. The old
   score does not count. If the item changes only wording or names that no test
   or rubric criterion checks, the score stands.
5. Do not close the slice while an item waits for the user. Ask about all open
   items in one message. After all answers arrive, run the slice again from RED
   at most once.

Do not ask the user about an item that you can settle from the evidence.

- The orchestrating session makes every edit to a spec (`docs/plans/<slug>/`)
  and to a rubric (`.cobuilder/rubrics/<slug>/`).
- RED, GREEN, and VALIDATE never edit a spec or a rubric. Do not give those
  edits to a subagent.
- If an accepted spec change or test change alters what the slice must do,
  update the matching rubric criteria in the same step. RED and GREEN cannot
  see the rubric.

## Slice note to project memory

On a PASS, store one short note in project memory while the cause is still
in view. The Hindsight Stop hook also stores the session transcript when the
session ends. A retry cause is hard to find in a long transcript.

If the session lists the `mcp__hindsight__retain` tool, call it once with
these fields:

- `bank_id`: the `bankIdTemplate` in `~/.hindsight/coding-agent.json`, with
  `{gitProject}` set to the folder name of the main worktree. The main
  worktree is the parent of `git rev-parse --path-format=absolute --git-common-dir`.
- `document_id`: `<feature-slug>-slice-<N>`. A second note for the same
  slice then replaces the first.
- `context`: `slice accepted`.
- `content`:

```
Slice <N> (<slice name>), epic <epic-id>, feature <feature-slug>.
Score: <overall_score>. Attempts: <attempt count>.
Retry cause: <cause, or 'none, passed on attempt 1'>.
Constraint the code does not show: <constraint, or 'none'>.
```

Then run `add-note <id> retained`. If the session does not list the tool, or the
call fails, run `add-note <id> absent` and continue.
A failed note never stops the loop.

**Do not lower the threshold to force a pass.** If 0.90 is unreachable, the
slice is too large, the rubric is flawed, or the design is wrong.

---

## Running the loop

**Manual (any harness).** Spawn the three named agents in turn — `implement:red`,
`implement:green`, `implement:validate` — with the Agent tool as described
above. Read each report before spawning the next subagent. This is the default
mode.

**Scripted (multi-agent workflows).** `workflows/slice-loop.js` in this skill
runs the loop with deterministic control flow. The user must explicitly opt in
to multi-agent orchestration before running the script. Invoke it with
`Workflow({scriptPath: "${CLAUDE_PLUGIN_ROOT}/skills/build/workflows/slice-loop.js", args: {...}})`
— `name: "slice-loop"` will not resolve, since the Workflow tool's `name`
input only looks up built-in or `.claude/workflows/`-registered workflows,
not plugin-shipped scripts. The script also has no filesystem access, so
each slice's `epicDesignExists` must be computed and passed in by the
orchestrating session (see the script's own args comment). The script does not run the agent-use check. Before the main session records a PASS from the script, it runs the check for that slice.

RED reports `sliceBase`, the full sha from `git rev-parse HEAD`, and `branch`, the output of `git rev-parse --abbrev-ref HEAD`, before it writes a file. The loop stops before GREEN when RED reports `master`, `main`, or a detached `HEAD`, so no commit lands on a protected branch. GREEN commits each attempt with `git commit` on the feature branch, and VALIDATE and the vocabulary agent get `--base <sliceBase>` and `--out <packet path>`. A failed attempt leaves a commit that git can roll back, and the diff from `sliceBase` still covers every attempt.

---

## Anti-patterns

| Anti-pattern | Failure mode |
|---|---|
| One agent performs RED, GREEN, and VALIDATE | The agent scores its own intent rather than its code. |
| GREEN edits a test to pass | The requirement changes silently. |
| Skipping RED because a test plan exists | A test plan is a list of names. RED creates a failing contract. |
| Lowering the threshold after failure | Hides defects and invalidates the quality gate. |
| Looping GREEN more than three times | Slices that fail three targeted attempts require design changes. |
| The validator relies on the GREEN report | Scores must rely on real test execution. |
| Building future slices early | Violates scope boundaries and increases diff size. |
