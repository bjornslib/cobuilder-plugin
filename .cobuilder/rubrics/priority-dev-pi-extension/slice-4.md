# Rubric: Slice 4 — Probe record

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E1
Slice goal: `probe-record.md` answers, from a live run in each host and quoting its `probe.jsonl` lines: how many stop events fire per turn, whether the overlay pane draws and takes `alt+p`, whether the OMP `ask` call can be held and answered, and the first line of an OMP session file
Test command: none. The evidence is `priority-dev/probes/host-probe/probe-record.md` and the files under `priority-dev/probes/host-probe/records/`. Run `cd priority-dev && npm test --workspace probes/host-probe` as a regression check.

The live files are: `records/pi-probe.jsonl`, `records/omp-probe.jsonl`, `records/pi-pane.txt`, `records/omp-pane.txt`, and `records/omp-session-head.json`. The GREEN agent saves each one under `priority-dev/probes/host-probe/`.

## Criteria

### C1 — The record answers the four questions, each from a live run [CRITICAL]
**Must be true:** `probe-record.md` has four answers, one for each question of the slice goal. Each answer is one plain sentence. Each states the host, and the Pi and OMP answers are separate where they differ. A question that the run could not answer says so and names the reason. No answer rests on a guess or on the docs only.
**Evidence to check:**
- Read `probe-record.md`. List the four answers: stop events per turn (Pi and OMP), overlay pane draws and `alt+p` (Pi and OMP), OMP `ask` held and answered (yes or no), first line of an OMP session file.
- Check that each answer cites a file under `records/` and quotes at least one line from it.
- `ls priority-dev/probes/host-probe/records`.
**Scoring:**
- 1.0 — four answers, both hosts where needed, each tied to a quoted live line.
- 0.5 — three answers are live, or one host is missing for one question with the reason stated.
- 0.0 — an answer is guessed, a question is missing, or no live file exists.

### C2 — Every quoted line exists in the saved log [CRITICAL]
**Must be true:** each `probe.jsonl` line that the record quotes appears, character for character, in `records/pi-probe.jsonl` or `records/omp-probe.jsonl`. Each file parses as JSON lines with `at`, `host`, `kind`, and `event`. The `host` field matches the file.
**Evidence to check:**
- `jq -c . priority-dev/probes/host-probe/records/pi-probe.jsonl | wc -l`, and the same for the OMP file. Both succeed with no parse error.
- `jq -r '.host' records/pi-probe.jsonl | sort -u` prints `pi`. The OMP file prints `omp`.
- For each quoted line in the record, `grep -F '<line>' records/*.jsonl` finds it. Script the loop with `grep -o '{"at".*}' probe-record.md`.
- The timestamps are real: `at` values are ISO times that rise in the file order.
**Scoring:**
- 1.0 — every quote matches, both files parse, and the hosts match.
- 0.5 — one quote is trimmed or reflowed but still matches by its fields.
- 0.0 — a quoted line is not in a log, a file does not parse, or a log looks invented (equal gaps, repeated `at`).

### C3 — The stop-event count is derived from the log, per turn, for each host [CRITICAL]
**Must be true:** the record gives a number of stop events per turn for Pi and for OMP, for at least two turns in each host. It names each event that fired (`agent_settled`, `agent_end`, `turn_end`, `session_stop`, or the real names). The number follows from the log. It tells which event the reader should bind, and says whether `session_stop` fired for a subagent or only for the main session.
**Evidence to check:**
- Count the `kind: "stop"` lines by `turn` and `event`: `jq -s 'map(select(.kind=="stop")) | group_by(.turn, .event) | map({turn: .[0].turn, event: .[0].event, n: length})' records/pi-probe.jsonl`, then the same for OMP.
- Compare each count with the number in the record.
- Check that the log holds at least two prompts per host (`turn` takes two values).
**Scoring:**
- 1.0 — the counts equal the log for both hosts and two turns, and the binding advice is stated.
- 0.5 — the counts are right but cover one turn in a host, or the binding advice is missing.
- 0.0 — a count differs from the log.

### C4 — The pane and the key are shown by the log and by a terminal capture
**Must be true:** for each host, the log holds `pane`/`open` and at least one `pane`/`render` line, and a `key` line for `alt+p`, or the record says the key did not arrive and names the key that did (for example the one the terminal sends). `records/pi-pane.txt` and `records/omp-pane.txt` are `tmux capture-pane -p` output that shows the overlay drawn at the right of the terminal. The record says whether the overlay takes focus and keys, and which pane keys each host keeps (`esc`, `s`, `e`).
**Evidence to check:**
- `jq -c 'select(.kind=="pane" or .kind=="key")' records/pi-probe.jsonl`, and the same for OMP.
- Read `records/pi-pane.txt` and `records/omp-pane.txt`. They show the probe pane text beside the host screen, not an empty frame.
- Compare the record's claim ("draws", "does not draw", "takes `alt+p`") with these lines.
**Scoring:**
- 1.0 — both hosts have log lines and a capture, and the record matches them, including a "no" answer where it applies.
- 0.5 — one host lacks a capture, or the keys kept by the host are not named.
- 0.0 — the record says the pane draws and the capture or log shows it does not, or the reverse.

### C5 — The OMP `ask` hold is tried and its outcome is logged
**Must be true:** `records/omp-probe.jsonl` holds `ask` lines for an `ask` call of the OMP built-in tool: `caught`, then `held`, then `answered` with `elapsedMs` of at least 20000 when the hold works. When it fails, the log holds `cut-off` or `error` with the host's message. The record answers yes or no, names the evidence line, and says what E7 does next (slice 16 ships a hold, or the OMP dialog opens as usual). It also says whether the Pi `AskUserQuestion` tool held and answered.
**Evidence to check:**
- `jq -c 'select(.kind=="ask")' records/omp-probe.jsonl` and the same for Pi.
- Check `elapsedMs` on the `answered` line, and that the call returned the answer to the agent (the record quotes the agent's reply or a tool result line).
- Check the record's yes or no against the lines.
**Scoring:**
- 1.0 — the outcome in the log equals the record, with the next step for E7 named, and the Pi result stated.
- 0.5 — the OMP outcome is right, but the Pi result or the E7 consequence is missing.
- 0.0 — no `ask` line exists for OMP, or the record contradicts the log.

### C6 — The OMP session file head is captured, and the record is consistent
**Must be true:** `records/omp-session-head.json` is the first line of a real OMP session file, taken with `head -n 1`. It parses as one JSON object. The record quotes it and says whether `type` equals `"session"`, as the dialect rule of `contracts.md` expects, and names the fields the header holds (`id`, `cwd`, and the version field, as found). It names the OMP session file path pattern. The record states each conflict with `contracts.md` or `02-architecture.md` (event names, shortcut, config path), or says there is none. It lists the `/host-probe` steps that it ran.
**Evidence to check:**
- `jq . priority-dev/probes/host-probe/records/omp-session-head.json`.
- `ls -t ~/.omp/agent/sessions/*/* | head -3` or the path that the record names, and `head -n 1` of the newest session: it has the same `type` and fields.
- `grep -n -i "conflict\|differs\|matches" probe-record.md`, and compare with `contracts.md` "Host events".
- `cd priority-dev && npm test --workspace probes/host-probe` still passes.
**Scoring:**
- 1.0 — the file is a real header, the record quotes it, and the conflicts are listed or marked none.
- 0.5 — the header is right but the conflicts section is missing.
- 0.0 — the file is not a session header, or it was typed by hand.

## Regression check
- `cd priority-dev && npm test --workspace probes/host-probe` passes with the slice 3 test count.
- Files outside `priority-dev/probes/host-probe` are unchanged, except that a name fix that the record proves (for example `contracts.md` host events) may be listed as a follow-up in the record, not applied here.
- No secret in the saved files: `grep -rniE "api[_-]?key|sk-|bearer " priority-dev/probes/host-probe/records` has no hit.
- `priority-dev/probes/host-probe/*.ts` change only for a bug that the live run found. The record names each such change.

## Out of scope — do not penalise
- The reader, the pane of the reader, `priority read`, and the core (slices 7 and 10 to 14).
- The question tool and its hold in the reader (slices 15 and 16). Slice 16 uses the answer here.
- A fix of the names in `contracts.md`, `02-architecture.md`, or the ADR. The record may list them.
- The orchestrator route (slice 17), and any PiHarness run.
- A third host, Windows, or a terminal other than `tmux`.
