# Slices: priority-dev-vision

Gate 4a for the eleven epics E0 to E10. E0 comes after the spikes E1 to E4. Slice numbers run across the program,
and the order of the table is the build order. The spikes E1 to E4 come
first, because each one can stop the program. E5 to E10 stay planned until
the spikes pass.

Tracker: the beads tracker holds these slices (seeded 2026-12-11). On
2026-12-12 the engineer moved E0 after E4, and `set-blocked-by` rewired the
epic blocks to match.

Test commands:

- Durable host adapter: `cd priority-dev && npm test --workspace hosts/durable`
- Core: `cd priority-dev && npm test --workspace core`
- Python: `uv run --project priority-dev pytest priority-dev/tests -q`

Rubrics path: `.cobuilder/rubrics/priority-dev-vision/`.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`priority-dev-vision/E1` — Durable host spike.** One Durable 1.8 host on the Lightning box, an orchestrator, and a team lead. | | | | |
| 1 | `priority-dev-vision/E1` | **The orchestrator wakes** | `spike-record.md` shows, from a live run on the Lightning box, that an Agents report and an admitted host input each wake the idle orchestrator. The record names the pinned versions and the npm names | 1 (attempt 1) | done |
| 2 | `priority-dev-vision/E1` | **A host kill keeps every report** | After `kill -9` during a team-lead task and a restart, the record shows the orchestrator and the team lead resume, and each report arrives once | 1 (attempt 1) | done |
| 3 | `priority-dev-vision/E1` | **Waiting-work report** | `waiting_work_report.ts` prints the conversations, the pending steers, and the attention items of a store as JSON, and it opens the store read-only beside a running host | 1 (attempt 1) | done |
| | **`priority-dev-vision/E2` — Remote tools spike.** Coding work on a second machine, in the R1 form and the R2a form. | | | | |
| 4 | `priority-dev-vision/E2` | **pi-env tools of a Durable team lead** | The record shows a Durable team lead run a shell tool and a file edit on the second machine through pi-env, and states what a dropped link does to a running tool. A Lightning sandbox target is a bonus line | 1 (attempt 1) | done |
| 5 | `priority-dev-vision/E2` | **A Pi session over pi-env** | The record shows the host start `pi --mode rpc` on the second machine through `openProcess`, send a prompt, read `agent_settled`, and send one `steer`. It states what a dropped link and a restart on the session file do | 1 (attempt 2) | done |
| | **`priority-dev-vision/E3` — Orchestrator answer score.** At least 80 labelled team-lead questions and a judge score. | | | | |
| 6 | `priority-dev-vision/E3` | **Labelled team-lead questions** | `team_lead_questions.jsonl` holds at least 80 team-lead questions from real Pi stops, each with a reference answer that the engineer confirmed. The judge model and its prompt are named | 1 (attempt 1) | done |
| 7 | `priority-dev-vision/E3` | **The orchestrator score** | `score-report.md` gives the judge score of the orchestrator on every question, with an interval, and says whether it reaches 0.60. Under 0.60 the report names abort gate 2 | 1 (attempt 2) | done |
| 20 | `priority-dev-vision/E3` | **The orchestrator score after tuning** | `score-report.md` gives a second run on the labels as the engineer corrected them, with orchestrator instructions built from his answers in sessions outside the set. It shows both runs with their intervals, and says whether the tuned run reaches 0.60. Under 0.60 the report names abort gate 2 again. The report counts the answers that escalate to the engineer in each run, and it flags each escalation on a row whose corrected reference is an answer, not an escalation | 1 (attempt 3) | done |
| 21 | `priority-dev-vision/E3` | **The orchestrator inspects the workspace** | `inspect_workspace` in `hosts/durable/workspace_inspection/` starts a fresh `pi -p` session in the folder of the team lead, with only the read, grep, find, and ls tools, and no session file, extension, skill, or MCP. Its answer comes back inside a quoted data block. `inspection-report.md` gives a run of the tuned orchestrator that may inspect once for each stop, in the workspace as it was at the newest commit before the stop, beside the tuned run with both intervals. It counts the inspections and the rows with no workspace, and says whether the run reaches 0.60 | — | pending |
| | **`priority-dev-vision/E4` — Stop reading route.** Route R2a first. R1 and R2b only when R2a fails a check. | | | | |
| 8 | `priority-dev-vision/E4` | **A stop reaches the orchestrator** | An R2a stop gives one `ChildReading` with the Reading, the full last response, and `transcriptRef`, inside the quoted data block. A repeat stop gives the same request id and no second input. `session_transcript` returns raw lines of the session file | 1 (attempt 2) | done |
| 9 | `priority-dev-vision/E4` | **The steer gate decides each steer** | `steer_team_lead` sends a steer only on ALLOW, after it writes the authorization record and checks `readingHash`. ASK or DENY sends nothing. After a restart the same steer is not sent twice | 1 (attempt 1) | done |
| 10 | `priority-dev-vision/E4` | **The probe names a route** | `probe-record.md` names the route from a live run, with the D1 score on its stops. If R2a fails a check, the record shows the R1 or R2b run that replaced it | 1 (attempt 2) | done |
| | **`priority-dev-vision/E0` — Pi host by capability.** The Pi host adapter split into capability packages. Comes after the spikes. | | | | |
| 19 | `priority-dev-vision/E0` | **The Pi host by capability** | Each file of `hosts/pi` sits in `stop_reading/`, `reader_pane/`, `question_hold/`, `draft_sending/`, or `test_support/`, with its test beside it. The root holds only `index.ts`, `engine_ports.ts`, the vendored `core/`, `package.json`, and `README.md`. Every Pi and OMP test passes with no assertion changed | 1 (attempt 2) | done |
| | **`priority-dev-vision/E5` — Policy core.** evaluate and the rules file replace the fixed rule list of the steer gate. | | | | |
| 11 | `priority-dev-vision/E5` | **evaluate decides the steer** | `core/policy_execution` evaluates a steer against `priority-policy.json`. The ADR-0053 table tests pass over the golden readings, and the steer gate calls evaluate with no change to the steer tool | 1 (attempt 1) | done |
| | **`priority-dev-vision/E6` — Orchestrator.** The orchestrator weighs D1, decides, and steers or notifies. | | | | |
| 12 | `priority-dev-vision/E6` | **The orchestrator notifies** | An ASK or DENY opens one attention item for each action hash, and a notifier sends it at level N0, N1, or N2 | 1 (attempt 1) | done |
| 13 | `priority-dev-vision/E6` | **The orchestrator answers** | On a fixed set of stops, the orchestrator sends its own chosen steer through the gate, and the authorization record holds `followsD1`. The rule `orchestrator-reply` in `priority-policy.json` lets a reply of the orchestrator pass the gate, also on a stop that asks for a person, and a change of its verdict to ASK sends each reply to the engineer again. A run log counts the stops that it closed and the stops that it sent to the engineer | 1 (attempt 1) | done |
| 22 | `priority-dev-vision/E6` | **A goal reaches success** | The engineer gives the orchestrator a goal on the web page. The orchestrator starts a team lead with `start_team_lead`, steers it, and the team lead finishes. A live run log shows each steer, the rule that allowed it, and the number of presses and answers that the engineer gave | 1 (attempt 1) | done |
| 26 | `priority-dev-vision/E6` | **A team lead with every tool in its own folder** | A team lead runs in a bubblewrap sandbox on the studio with every Pi tool and the sub-agent extension: it reads, writes, and runs only inside its folder and its session folder, and it can start its own sub agents. A live run shows a sub agent's file in the workspace, and a read of the `.env` and a write outside the folder both fail | 1 (attempt 3) | pending |
| | **`priority-dev-vision/E7` — Agent board.** Board threads and a host wake rule. | | | | |
| 14 | `priority-dev-vision/E7` | **A blocker gets an answer** | A team lead posts a blocker, the wake rule wakes the receiver, the receiver replies, and the thread holds both posts | — | pending |
| | **`priority-dev-vision/E8` — Human channel.** Telegram and a web page reach the orchestrator through a gateway in the host. | | | | |
| 15 | `priority-dev-vision/E8` | **Telegram reaches the orchestrator** | An authenticated Telegram message reaches the orchestrator with a request id from its update id, and the answer returns. An unknown sender gets no input | 1 (attempt 1) | done |
| 16 | `priority-dev-vision/E8` | **The web page** | The web page from the Gate 2b design shows the conversation and the open attention items, and an answer there reaches the orchestrator. Allow on an item sends its steer to the team lead as the engineer's press, and Deny sends nothing; both close the item and tell the orchestrator | 1 (attempt 2) | done |
| 23 | `priority-dev-vision/E8` | **Telegram follows a job** | A job that the engineer starts on Telegram sends each later message to him, each escalation, and each attention item to his chat, and a job from the web page sends none. With `--telegram-all-jobs bjorn_u`, every job sends to that user's chat once he has written to the bot. A live run shows a team lead's result reach the chat with no question from the engineer | 1 (attempt 1) | done |
| 24 | `priority-dev-vision/E8` | **Secrets by name** | A goal or steer names a vault secret as `secret:NAME`, and the team lead starts with only the named secrets and the model key in its environment. The host redacts every vault and key value from the text that reaches the orchestrator model, the web page, Telegram, and the conversation view. A live run shows a team lead use a vault secret whose value appears nowhere the host shows or stores | 1 (attempt 1) | done |
| 25 | `priority-dev-vision/E8` | **The conversation view** | A read-only tab on the web page lists each Durable conversation of the store and shows its entries in order, with tool calls and results, gate decisions, authorization records, and attention items, a filter by kind, and a link for each entry. A live check shows the orchestrator's tool calls of a real job | 1 (attempt 1) | done |
| | **`priority-dev-vision/E9` — Uber orchestrator.** One agent over several orchestrators. | | | | |
| 17 | `priority-dev-vision/E9` | **Two goals, one report** | The uber orchestrator gives a goal to each of two orchestrators, both finish, and it reports both to the engineer | — | pending |
| | **`priority-dev-vision/E10` — Lightning sandboxes.** Tools in a Lightning sandbox. | | | | |
| 18 | `priority-dev-vision/E10` | **Tools in a sandbox** | A team lead's tools run in a Lightning sandbox that the host starts and stops, and the record states the start time and the cost | — | pending |
