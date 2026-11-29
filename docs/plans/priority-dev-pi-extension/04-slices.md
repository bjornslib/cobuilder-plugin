# Slices: priority-dev-pi-extension

Gate 4a for all eleven epics, E0 to E10. Slice numbers run across the
program. The order of the table is the build order. E8 to E10 are the planned
orchestrator: the slices are written now, and the engineer decides after E7
whether they start in this program.

Test commands:

- Python: `uv run --project priority-dev pytest priority-dev/tests -q`
- Claude Code plugin: `claude plugin test priority-dev/hosts/claude-code`
- TypeScript core and Pi package: `npm test --workspaces` in `priority-dev/`
- Repo: `uv run pytest tests -q`

Rubrics path: `.cobuilder/rubrics/priority-dev-pi-extension/`.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`priority-dev-pi-extension/E0` — Layout.** Move the priority reader into priority-dev, rename files by their result, and give priority-dev its own marketplace. | | | | |
| 1 | `priority-dev-pi-extension/E0` | **Plugin from the priority-dev marketplace** | `/plugin marketplace add ./priority-dev` lists `cobuilder-priority`, and `/plugin install cobuilder-priority@priority-dev` installs it from `priority-dev/hosts/claude-code`. `/cobuilder-priority:install` writes the reader settings under the new key. The cobuilder-plugin marketplace and the umbrella install no longer name the plugin. `claude plugin test priority-dev/hosts/claude-code` and `uv run pytest tests -q` pass | 1 (attempt 1) | done |
| 2 | `priority-dev-pi-extension/E0` | **Python files named by their result** | Every file of `priority-dev/src/priority` and `priority-dev/tests` sits at its path in the layout of `02-architecture.md`. `uv run --project priority-dev pytest priority-dev/tests -q` passes with the same test count as before. The saved D1 program loads, and `priority interpret` prints the same reading for a stored transcript. The structure record shows no twin-name finding under `priority-dev/src` | 1 (attempt 3) | done |
| | **`priority-dev-pi-extension/E1` — Host probe.** The stop events, the pane, the question hold, and the session header in Pi and OMP. | | | | |
| 3 | `priority-dev-pi-extension/E1` | **Probe extension** | `priority-dev/probes/host-probe` loads in Pi with `pi install` and in OMP with `omp plugin link`. It writes one line to `probe.jsonl` for each stop event, pane draw, key, and question call, and it can hold a question call. Its tests pass | 1 (attempt 2) | done |
| 4 | `priority-dev-pi-extension/E1` | **Probe record** | `probe-record.md` answers, from a live run in each host and quoting its `probe.jsonl` lines: how many stop events fire per turn, whether the overlay pane draws and takes `alt+p`, whether the OMP `ask` call can be held and answered, and the first line of an OMP session file | 1 (attempt 2) | done |
| | **`priority-dev-pi-extension/E2` — Priority transcript.** Transcript adapters for claude-code and pi, and the priority transcript. | | | | |
| 5 | `priority-dev-pi-extension/E2` | **Claude Code through the transcript writer** | The brief builder reads only a priority transcript. A Claude Code session goes through `host_transcript_dialect.py`, `from_claude_code.py`, and `priority_dev_transcript_writer.py`, and the 56 scored briefs stay byte-identical. A Bash call of `priority read` and its result do not reach the next brief | 1 (attempt 2) | done |
| 6 | `priority-dev-pi-extension/E2` | **A Pi or OMP session gives a brief** | `uv run priority brief <pi-session.jsonl>` prints a stop brief of the active branch. A compaction or branch summary shows as a summary line, never a client error. A `priority_read` tool call and its result do not reach the brief. The digest store keys on the session id | 1 (attempt 2) | done |
| | **`priority-dev-pi-extension/E3` — priority read.** One Reading as JSON for any session file. | | | | |
| 7 | `priority-dev-pi-extension/E3` | **One Reading for one session file** | `uv run priority read <session-file>` prints one Reading with the digest, the steps, `host`, `dialect`, and `score_holds`, for a Pi, OMP, or Claude Code session file, with no dialect flag. Only the digest brief can shrink. An over-budget interpreter brief gives an abstain. A bad file exits 1 before any model call | — | pending |
| | **`priority-dev-pi-extension/E4` — Program score.** Score D1 on Pi and OMP stops before any host code. | | | | |
| 8 | `priority-dev-pi-extension/E4` | **Score holds for Claude Code** | `program-scores.json` holds the 56-stop Claude Code score of D1. `priority read` on a Claude Code file prints `score_holds: true`, on a Pi file `false`, and with another program `false` | — | pending |
| 9 | `priority-dev-pi-extension/E4` | **Pi and OMP score** | A labelled sample of Pi and OMP stops from at least 5 sessions exists. A score report gives D1's score and the interval of its difference from 0.654. `program-scores.json` gets the `pi` entry, and `priority read` on a Pi file prints the matching `score_holds`. When the score is clearly below 0.654, the report says that abort gate 3 fires | — | pending |
| | **`priority-dev-pi-extension/E5` — Priority core.** The TypeScript core in priority-dev/core, and the Claude Code plugin on it. | | | | |
| 10 | `priority-dev-pi-extension/E5` | **Cards and drafts from the core** | `priority-dev/core/cards_generation` gives the card view and the draft text. Every golden reading in `core/golden_readings` gives its expected card and draft in the core tests and in the Claude Code plugin tests. The 25 Claude Code test files pass unchanged | — | pending |
| 11 | `priority-dev-pi-extension/E5` | **Reader queue from the core** | The Claude Code plugin runs each stop through `core/queue_reader`: one reading at a time, the newest waiting stop only, and a pending record that a reload restores. It reaches the process, store, and clock only through `core/host_ports.ts`. The plugin tests pass unchanged, and the boundary records cover `priority-dev/core` and `priority-dev/hosts` | — | pending |
| 21 | `priority-dev-pi-extension/E5` | **The Claude Code plugin reads with one command** | The plugin runs each stop through `priority read` and the core's one-command read. The two-command read and the three re-export files are gone. The plugin tests import from the core and pass. A reading in Claude Code shows the same card and draft as before for the golden readings, and carries `host`, `dialect`, and `score_holds` | — | pending |
| | **`priority-dev-pi-extension/E6` — Pi reader.** The Pi package for Pi and OMP: install, switch, stop reading, pane, marks, Send, and the priority_read tool. | | | | |
| 12 | `priority-dev-pi-extension/E6` | **A stop gives a card in the pane** | In Pi and in OMP, `/priority-on` turns the reader on, and a turn end gives one reading, once, in the pane at the right. The status line shows the running and done states. `alt+p` focuses the pane. With the reader off, a turn end runs nothing | — | pending |
| 13 | `priority-dev-pi-extension/E6` | **Send the chosen steps** | In the pane, the engineer selects steps, reads the draft, and presses `s` to send it or `e` to edit it. The mark records `sent`, and a verdict and a note can be added. Marks and readings follow the session branch after a reload. A notify step shows above the editor, and a reading that needs the engineer raises a toast | — | pending |
| 14 | `priority-dev-pi-extension/E6` | **The priority_read tool** | A coding agent in Pi or OMP calls `priority_read` and gets one Reading in `details`, with no pane drawn. With no `session_file`, it reads the current session. The next brief of that session leaves the call out | — | pending |
| | **`priority-dev-pi-extension/E7` — Questions.** The question hook for the question tool of each host. | | | | |
| 15 | `priority-dev-pi-extension/E7` | **A Pi question in the pane** | With the reader on, an `AskUserQuestion` call in Pi opens the question card in the pane, holds the call, and Send returns the answers. The reading fills in under the card with `stop_kind: question`. When the hold fails, the host dialog opens and the reading shows beside it | — | pending |
| 16 | `priority-dev-pi-extension/E7` | **An OMP question** | When probe E1 shows that OMP's `ask` call can be held, an `ask` call with `questions[]` opens the question card and Send answers it, and an HTML-only call gets no reading. When the probe shows it cannot, the OMP dialog opens as usual and the reader adds nothing. A test covers the branch that the probe chose | — | pending |
| | **`priority-dev-pi-extension/E8` — Orchestrator probe.** The route from a PiHarness child to its orchestrator and to a reader. Planned. | | | | |
| 17 | `priority-dev-pi-extension/E8` | **A working route** | `probe-record.md` names one route, from a live run, by which a child started with PiHarness gives the orchestrator a Reading of its stop. A container child that runs the Pi package is tried first | — | pending |
| | **`priority-dev-pi-extension/E9` — Policy.** evaluate and the rules file, in the core. Planned. | | | | |
| 18 | `priority-dev-pi-extension/E9` | **evaluate decides** | `core/policy_execution` evaluates an action against `priority-policy.json`. Table tests over the golden readings pass: the first DENY wins, then ASK, then ALLOW, no match gives ASK, a question stop gives ASK, and an ALLOW needs the newest Reading with `score_holds`, no `needs_human`, and no abstain. Each decision holds the rule id, the policy hash, the action hash, and the state digest | — | pending |
| | **`priority-dev-pi-extension/E10` — Orchestrator.** The Pi Durable orchestrator: child hook, advisor, actuator, and notifications. Planned. | | | | |
| 19 | `priority-dev-pi-extension/E10` | **The orchestrator notifies** | A child's stop sends `child.reading`. The advisor proposes an action, `evaluate` decides, and an ASK or DENY opens an attention item that a notifier sends to the engineer | — | pending |
| 20 | `priority-dev-pi-extension/E10` | **The orchestrator answers** | An allowed action reaches the child with `submit`, `steer`, or `signal`, after the actuator writes the authorization record and runs `evaluate` again. A changed draft or a second send with the same action hash sends nothing | — | pending |
