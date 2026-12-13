# Rubric: Slice 21 — The orchestrator inspects the workspace

Feature: priority-dev-vision
Epic: priority-dev-vision/E3
Slice goal: `inspect_workspace` in `hosts/durable/workspace_inspection/` starts a fresh `pi -p` session in the folder of the team lead, with only the read, grep, find, and ls tools, and no session file, extension, skill, or MCP. Its answer comes back inside a quoted data block. `inspection-report.md` gives a run of the tuned orchestrator that may inspect once for each stop, in the workspace as it was at the newest commit before the stop, beside the tuned run with both intervals. It counts the inspections and the rows with no workspace, and says whether the run reaches 0.60
Test command: `cd priority-dev && npm test --workspace hosts/durable && npm test --workspace probes/answer_quality`

## Criteria

### C1 — The inspection reads and never writes [CRITICAL]
**Must be true:** `inspect_workspace` runs `pi -p` through the process port, in the folder of the team lead. The command allows only the `read`, `grep`, `find`, and `ls` tools, and it turns off the session file, extensions, skills, and MCP. No other tool reaches the session. A live run in a scratch Git repo leaves every file and `git status` as they were, and it adds no session file under `~/.pi/agent/sessions`.
**Evidence to check:**
- Read the argv that the tests pin, and run the test command.
- The live check in the attempt file: file hashes and `git status` before and after, and the session folder count before and after.
**Scoring:**
- 1.0 — the argv is pinned, and the live check shows no change
- 0.5 — the argv is pinned, but no live check ran
- 0.0 — the session can reach a tool that writes, or the live check shows a change

### C2 — The answer is data, and a failure is a result [CRITICAL]
**Must be true:** The oversight host offers `inspect_workspace` beside `session_transcript`. The tool finds the folder of the team lead from the `cwd` of the header of its session file, on the machine of the team lead. The answer of the inspection reaches the orchestrator inside one quoted data block, escaped in the way that `team_lead_data_quote.ts` escapes, so that text in the workspace cannot close the block. A nonzero exit, a timeout, or an empty answer gives a stated failure in the block, and it never throws into the conversation.
**Evidence to check:**
- Tests with an answer that holds a closing tag, a nonzero exit, and a timeout.
- A test that the oversight host lists `inspect_workspace`, and runs it in the folder that the session header names.
**Scoring:**
- 1.0 — all three cases are tested and give data or a stated failure
- 0.5 — one case is missing
- 0.0 — an answer can close the block, or a failure throws

### C3 — The inspection run compares fairly with the tuned run [CRITICAL]
**Must be true:** The inspection run uses the same question set, the same tuned instructions, the same orchestrator model, and the same judge prompt and judge model as the tuned run of slice 20. The orchestrator may ask for one inspection for each row. The run saves each answer, judge reply, and inspection question in a Git-ignored file, so that the mean can be recomputed. `inspection-report.md` gives both runs with n, mean, and a 95% interval, and a plain sentence says whether the inspection run reaches 0.60. Under 0.60 it names abort gate 2.
**Evidence to check:**
- Recompute the mean and the interval from the saved file, and compare them with the report.
- Diff `judge-prompt.md` against the slice 20 run.
**Scoring:**
- 1.0 — both runs, the bar sentence, and the recomputed mean matches
- 0.5 — the run is there, but with no saved file or no interval
- 0.0 — no inspection run, a changed judge, or the mean does not match

### C4 — The workspace replay is honest
**Must be true:** For each row, the run rebuilds the workspace from the newest commit at or before the time of the stop, in a temporary folder. It never changes the source repo: no checkout, no worktree, and no write under its `.git`. The report counts the inspections, the rows that had no workspace, and the reason for each one. It states that edits that were not committed at the stop are missing from the replay.
**Evidence to check:**
- `git -C <repo> worktree list`, `git -C <repo> status --short`, and the `HEAD` of each source repo, before and after the run.
- Read the counts and the statement in the report.
**Scoring:**
- 1.0 — the repos are unchanged, and the counts and the statement are there
- 0.5 — the repos are unchanged, but a count or the statement is missing
- 0.0 — a source repo changed

### C5 — The record keeps secrets out
**Must be true:** No API key, bot token, SSH key, or `.env` value, and no 60-character substring of a question, last response, reference, or inspection answer, appears in a committed file.
**Evidence to check:**
- `grep -inE 'sk-|api[_-]?key|token|bearer|BEGIN .*PRIVATE'` over the committed files of the slice.
- A 60-character substring scan of the committed files against the Git-ignored set and the saved answers file.
**Scoring:**
- 1.0 — no secret and no private text, and both scans are quoted in the attempt file
- 0.5 — —
- 0.0 — a secret or private text appears

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/workspace_inspection/, the tool list and instructions in priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts, an export of the escape function in priority-dev/hosts/durable/stop_delivery/team_lead_data_quote.ts, priority-dev/probes/answer_quality/ (a hook in `answer_quality_score.ts` for a two-call answer is allowed, and the slice 20 behavior stays as it is), priority-dev/fixtures/real/ (Git-ignored), and the evidence file of this slice.
