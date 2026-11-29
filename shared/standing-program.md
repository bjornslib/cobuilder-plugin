---
title: Standing program
status: active
type: reference
---

# The standing program

The standing program is the design `codebase-quality-and-cohesion`. It holds the confirmed structure findings that lie outside the scope of the current work. The design stays at stage `backlog`.

Each set of confirmed findings becomes one epic of the program. Each finding in the set becomes one slice of that epic. ADR-0051 decides this. Design mode decides which epics the engineer builds (ADR-0035).

Two steps write to the program. Architect review mode adds its debt findings. The slice loop adds the findings that lie outside the scope of an epic. Both use the steps below.

## First use

Run these steps once in a repo. Skip a step when its result already exists.

1. Check that `docs/architecture/designs/codebase-quality-and-cohesion/goal.json` exists. When it is missing, write the file from the json block at the end of this file. Write the block without changes. Never overwrite an existing `goal.json`.
2. Set the program stage. Run this call:

```bash
uv run "${CLAUDE_PLUGIN_ROOT}/shared/tracker.py" set-program-stage codebase-quality-and-cohesion backlog --plans-dir docs/plans
```

A repeat call changes nothing. The call exits 4 when `goal.json` is missing, so run step 1 first. Exit 2 means the repo has no tracker. Stop, and tell the engineer to run `/cobuilder-full-lifecycle:install`.

3. Check that `docs/plans/codebase-quality-and-cohesion/04-slices.md` exists. When it is missing, create the folder and the file. Write a title line, then the table header and the separator row:

```markdown
# Slices: codebase-quality-and-cohesion

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
```

4. Check that `docs/plans/codebase-quality-and-cohesion/00-status.md` exists. The regenerate call in the steps below needs this file. When it is missing, write it with a title line and an empty slices section:

```markdown
# Status: Codebase quality and cohesion (codebase-quality-and-cohesion)

## Slices
```

## Add one set of findings

A set is one of two kinds. It is the out-of-scope findings of one slice, or the debt findings of one architect review run. Each set becomes one epic, never more. Each finding in the set becomes one slice of that epic.

Run these steps for each set. Read the table of `04-slices.md` before you write a row.

1. Pick the next epic id, `E<k>`. Take the highest epic number in the header rows, and add one. The first set gets `E1`.
2. Pick a row number for each finding. Take the highest row number in the file, and add one for each finding. Keep the order of the findings.
3. Write one epic header row. Put it above the slice rows of the epic. Leave the `#` cell empty:

```markdown
| | **`codebase-quality-and-cohesion/E<k>` — <epic title>.** <one testable outcome> | | | | |
```

4. Write one slice row for each finding, below the header row. Use this shape. Name the finding in the Slice cell. Write the check that proves the fix in the Ends with cell. Leave the Score cell empty:

```markdown
| <row number> | `codebase-quality-and-cohesion/E<k>` | <finding name> | <check that proves the fix> | | planned |
```

5. Run the add call. Repeat `--finding` for each finding. Use the row number as `<n>`, and the finding key from the record as `<key>`:

```bash
uv run "${CLAUDE_PLUGIN_ROOT}/shared/tracker.py" add-findings-epic codebase-quality-and-cohesion/E<k> --plans-dir docs/plans --finding <n>=<key> --finding <n>=<key>
```

6. When the call exits 4 and the message names a key that an open slice holds, drop the slice row of that finding. Then run the call again with the other findings. When no finding remains, drop the epic header row too. When the message names no held key, correct the arguments and run the call again.
7. When the call fails with any other exit code, stop and tell the engineer the error message.
8. When the add call succeeds, run the regenerate call. It rewrites the status lines from the tracker. When it exits 3 for a missing status file, run the first-use steps first, then run it again.

```bash
uv run "${CLAUDE_PLUGIN_ROOT}/shared/tracker.py" regenerate-status-files codebase-quality-and-cohesion --plans-dir docs/plans
```

At the end of the work, list each new epic to the engineer.

## Goal file

Write this block to `goal.json` on first use:

```json
{
  "name": "codebase-quality-and-cohesion",
  "title": "Codebase quality and cohesion",
  "outcome": "Each confirmed structure finding outside the current work is recorded as an epic with one slice per finding, and the engineer picks the epics to build.",
  "stage": "backlog",
  "done_when": [],
  "abort_if": [],
  "epics": []
}
```
