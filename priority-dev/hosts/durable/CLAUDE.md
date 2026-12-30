# CLAUDE.md: the durable host

This is the live host of priority-dev. Studio operations are in [../../CLAUDE.md](../../CLAUDE.md). Diagrams:
[host-runtime.svg](../../docs/diagrams/host-runtime.svg) and
[stop-to-steer.svg](../../docs/diagrams/stop-to-steer.svg).

## Shape

One Node process holds the orchestrator (a Pi Durable conversation on a SQLite store), the web page, the
Telegram gateway, and the timers. The entry point is `engineer_channels/web_page_host.ts`. Its header comment
lists each flag. `team_lead_oversight/oversight_host.ts` wires the parts.

Each team lead is its own `pi --mode rpc` process, in a bubblewrap sandbox, on this machine (`--team-leads
local`) or an ssh host (`--team-leads ssh:<name>`).

Node runs the `.ts` files with no build. `core/` imports with no `.ts` ending, so the entry point registers a
resolve hook first. Read the header comment of a file before you edit it.

## Module map
**Host, models, and settings**
- `team_lead_oversight/`: the oversight host, the tools of the orchestrator, the refused call guard
- `conversation_host/`: inputs and records of the orchestrator conversation, its model
- `orchestrator_judgement/`: the reply rules in the orchestrator prompt, the decision log
- `model_settings/`: the model of each use and its source
- `host_config/`: the config file: parse, save, model check, repo list
- `coding_harness/`: the adapter that alone knows Pi argv, RPC events, session files, sub agent types
**Team leads and their machine**
- `team_lead_machine/`: run a program locally or over ssh
- `team_lead_sandbox/`: the bubblewrap argv and the agent folder of a lead
- `team_lead_registry/`: records, names, status, restart, work missed while the host was down
- `team_lead_board/`: the board calls of team leads, blockers, interrupted calls
- `repo_workspace/`: the repo of a goal, its mirror, and each clone
- `secret_sharing/`: the vault, the grant, the narrowed launch, redaction
**Start a job**
- `goal_delivery/`: `start_team_lead`, repo start, a start that waits for a grant
- `team_file/`: a team file, its card, and one confirmed start
- `done_check/`: the `Check:` command of a goal, run in a sandbox
**Stops and steers**
- `stop_delivery/`: the RPC route, stops, safe read, reading, quoting, processes, meter figures
- `lead_threads/`: one board thread for each lead, with owed posts and missing stops
- `waiting_lead/`: the waiting state and the held board steer of a lead
- `steer_gate/`: the policy verdict on a steer or a board post
- `decider_call/`: the call to an outside decider for a `DECIDE` rule
- `steer_delivery/`: `steer_team_lead`, the authorization record, sent once
- `policy_source/`: the policy file and the answer switch
**Board of the orchestrator**
- `orchestrator_board/`: `board_post`, held posts, the read-only board
- `board_wake/`: wake inputs and steers for board posts
- `board_view/`: the board as the page shows it
**The engineer**
- `engineer_channels/`: web gateway, page scripts (`web_page/`), Telegram, presses, inert text
- `telegram_delivery/`: the job chat and the outbox
- `attention_notification/`: items, levels, escalations, silent stops, process exits
- `conversation_view/`: the conversations as entries
- `day_report/`: the day report on the page and to Telegram once a day (`--report-at`)
**Looking and waiting**
- `workspace_inspection/`: a fresh read-only inspector session in a job folder
- `transcript_lookup/`: raw lines of a session file
- `waiting_work_report/`: read-only reads of the live documents of a store
- `keep_awake/`: the beat file that keeps the machine up
**Tests and scenarios**
- `test_support/`: fakes, scenes, stubs, and killable processes
- `scenario_run/`: run a file of `priority-dev/scenarios/` on the studio
- `scenario_replay/`: record a run and replay its stops with no machine
- `scenario_telegram/`: a fake Telegram Bot API

## The path of one team lead stop

1. `stop_delivery/rpc_team_lead_route.ts` sees the end of a turn and calls the stop handler that
   `team_lead_oversight/oversight_host.ts` set.
2. `stop_delivery/deliver_stop.ts` reads the session file (`session_read.ts`) and starts `priority read` on
   the machine of the team leads (`child_reading.ts`), after the digest run.
3. For a job with a check and a `done` reading, `done_check/stop_check.ts` runs the check first.
4. The stop goes into the lead thread, and one input goes to the orchestrator (`team_lead_data_quote.ts`). A
   reading that is not ready follows as a record that starts no turn.
5. The orchestrator calls `steer_team_lead` (`steer_delivery/steer_tool.ts`). A text that starts with
   `Escalate:` opens a question item and sends nothing.
6. `steer_gate/steer_gate.ts` decides. ALLOW sends the steer. ASK and DENY send nothing and open an attention
   item. A `DECIDE` rule first asks its decider.
7. The press of the engineer (`engineer_channels/engineer_press.ts`) sends the held steer through the same
   send path.

## Invariants

**Grants**
- A new team lead gets a secret or a repo only from the message of the engineer that started the turn
  (`secret_sharing/engineer_grant.ts`). Only the web and Telegram gateways and a replay place an engineer
  entry (`engineer_channels/engineer_input.ts`). A forwarded message grants nothing.
- Quoted and forwarded text is inert: `secret:` and `repo:` get a space (`engineer_channels/inert_text.ts`).
- The repo list only limits. It grants nothing (`host_config/repo_list.ts`). A bad or removed config file
  refuses each repo.
- The config file must not be inside the jobs or repos folder (`host_config/config_path.ts`).
- A team card starts its job once, and only for the same text and values that it showed
  (`team_file/team_card.ts`). Loading a file starts nothing.

**Once only, also over a restart**
- A stop has the request id `stop:<session>:<leaf>`, and Durable keeps the first submission
  (`stop_delivery/deliver_stop.ts`, `conversation_host/host_input.ts`).
- A steer has an authorization record. A retry looks for the steer id in the session file before it sends
  (`steer_delivery/steer_team_lead_tool.ts`, `steer_delivery/steer_sent_once.ts`).
- A lead thread post that is owed stays in the store until the board holds it (`lead_threads/owed_post.ts`).
- A host that was down delivers missed stops and reports lost steers (`team_lead_registry/missed_work.ts`).
- Test each new write to the outside with a kill before and after the commit.

**Isolation**
- A team lead writes its job folder, so a session file can be a link or a pipe. Read it only with the safe
  read (`stop_delivery/session_read.ts`).
- The sandbox binds the system folders read-only, and the work and session folders read-write. `/tmp` is empty
  and the process namespace is its own. The network stays open (`team_lead_sandbox/sandbox_argv.ts`).
- `--team-leads` needs `--sandbox` (`engineer_channels/web_page_host.ts`).
- The done check sees no variable of the host (`env -i`), only the folders that it binds, and an open network.
  It runs the committed work with the test, script, and runner config files of the base, and only the exit
  code counts (`done_check/check_sandbox.sh`, `done_check/done_check.ts`, `done_check/check_overlay.js`).
- The check command comes only from the `Check:` line of a `Goal:` message of the engineer
  (`done_check/goal_input.ts`). A team file with such a line is refused (`team_file/team_file.ts`).

**Output**
- Each value of the vault and of `.env` that the host learned is redacted
  (`secret_sharing/secret_redaction.ts`). Redact before you cut a text.
- Text of a team lead reaches the model escaped, inside a data block (`stop_delivery/team_lead_data_quote.ts`,
  `workspace_inspection/inspection_quote.ts`, `board_wake/board_wake.ts`).
- The page sets text, never HTML (`engineer_channels/web_page/`). Each API call needs the bearer token
  (`engineer_channels/web_gateway.ts`). On a socket, the mode is 600 (`engineer_channels/page_socket.ts`).

## Tests

Tests sit beside the code as `*.test.ts`. Scenes (`*_scene.ts`) build a real host with fake routes and
scripted models. A `killable_*.ts` file is a real host process that dies by SIGKILL at one point, and its test
starts a second host on the same store. Scenes and killable files import no test runner where the child
process uses them.

Run from `priority-dev/`:

```
npm test -w hosts/durable                                      # all host tests
npm test -w hosts/durable -- steer_gate/steer_gate.test.ts     # one file
```

Special needs:

- **pi-subagents**: the `coding_harness/pi/sub_agent_extension*.test.ts` files and `sub_agent_model.test.ts`
  need pi-subagents 0.27.0 in `~/.pi/agent/npm/node_modules/@tintinweb/pi-subagents`, or `PI_SUBAGENTS_DIR`.
  Without it they fail.
- **GNU `dd`**: safe read, digest wiring, own session, and missed work tests are skipped without it. On macOS,
  install coreutils for `gdd`.
- **`bwrap`**: the cases that run a real sandbox are skipped without it. The exceptions are `done_check/done_check.test.ts` and
  `done_check/check_sandbox.test.ts`: 12 of their cases fail without it, so they always fail on macOS.
- **`lsof`**: `engineer_channels/web_page_host_socket.test.ts` uses it.
- **Linux**: one case of `engineer_channels/web_page_host_stop.test.ts` runs only there.

To see the page by hand with no team lead, run `node test_support/web_page_preview.ts` in `hosts/durable/`.
