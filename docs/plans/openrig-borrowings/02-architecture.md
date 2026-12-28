# Architecture: openrig-borrowings

Grounded in `contracts.md` of the design, in ADR-0054, ADR-0056 to ADR-0060, and
ADR-0064, and in the plans of board E8 and E9. All paths start at
`priority-dev/hosts/durable/`.

## The base

The plan starts from the end state of board E8 and E9 of `priority-dev-board`.
Each row names what a board slice gives and which slices here use it.

| Board slice | What it gives | State | Slices here |
|---|---|---|---|
| 32 | The beat file. A studio stop can lose the last writes | Built | 14, 21, 24 |
| 33 | `team_lead_machine/`, `--team-leads local` or `ssh:<name>`, `--home` | Built | 9, 10, 13, 15, 27 |
| 34 | `coding_harness/`, with each Pi flag, line, and session parser | Built | 9, 10, 12, 14, 17, 19, 25, 26 |
| 26 | A role prompt file in a team lead launch | Built | 19 |
| 27 | The orchestrator prompt from `priority-dev/agents/orchestrator.md`, set at each start | Built | 7, 17, 27, 28 |
| 28, 29 | `raise_blocker`, its thread, and the wake of a reply | Built | 13, 20, 29 |
| 35 | The host starts with the studio, through `host.sh`, and `deploy.sh` sends the code | Built | 9, 16, 17, 24 |
| 36 | An Allow press starts a stopped team lead, then sends once | Built | 11, 13 |
| 37 | The idle studio stops itself. The route tracks a turn in progress | Built | 20, 24, 26, 29 |
| 38 | One command opens the page from the laptop | Built, live proof open | none |

A Pi fact goes only in `coding_harness/pi/`. So the team lead view, the figures,
and the missed work add members to the adapter. Board slice 34 gives the adapter
`session.workFolder(header)`. That member reads the folder from a file that the
team lead writes. Slice 9 removes it.

With `--team-leads local`, the team lead machine is the machine of the Durable
host, the studio. A read or a bind that a team lead controls can then reach the
files of the host. So epic E2 comes early.

## Fit

| Module | Role today or after board E8 and E9 | Change | Epic |
|---|---|---|---|
| `lead_threads/` (new) | None | One thread for each team lead, with each steer, report, and stop | E0 |
| `steer_delivery/`, `core/policy_execution/` | A steer needs a reading hash | A name and a text. No reading and no length holds a steer | E0 |
| `board_wake/`, `waiting_lead/` | Counts, and a hold after a failed reading | No counts. Waiting messages join into one turn | E0 |
| `priority-dev/src/priority/reading/` | One read at the stop, up to 160,000 characters | A digest that runs with the lead, at any length | E0 |
| `secret_sharing/` | Grant rule (E1 in part), narrowed launch | Names from the starting message only. A read-only bind for git | E1, E2 |
| `engineer_channels/` | Web page, gateways, presses | Forwarded messages are not his. Grant press. New routes and tabs | E1, E2, all |
| `goal_delivery/` | `start_team_lead` | Held start. A repeat of a stored start starts nothing | E1 |
| `repo_workspace/` | Shared mirror and worktrees | Host-only mirror, one clone for each job | E2 |
| `workspace_inspection/` | Folder from the session header | Folder from the host | E2 |
| `team_lead_registry/` | Team lead record and restart | Grant mark, model, catch-up after a restart | E2, E3 |
| `stop_delivery/` | Route, stop read, turn in progress | Safe session read, mark and stop, model check, exit signal | E2, E3, E5, E7 |
| `coding_harness/` | Pi adapter | Model list, resume state, entries, figures, sub agent files | E3, E7, E4 |
| `attention_notification/` | One open item for each held act | Item kinds, closing reasons, closed records, silent stop | E1, E5, E8 |
| `conversation_view/` | Orchestrator entries about a team lead | Own session entries | E7 |
| `model_settings/` | Model of each use | The config file wins, and each value keeps its source | E4 |
| `host_config/` (new) | None | Config file, model check, repo list | E4 |
| `day_report/` (new) | None | Folds records into one report, and sends it | E6 |
| `done_check/` (new) | None | Reads goal and check, and runs the check with no secrets | E8 |
| `team_file/` (new) | None | Closed team file, card, and confirm | E9 |

## Endpoints

Each route needs the page token.

| Route | Change | Epic |
|---|---|---|
| `GET /api/state` | Item `kind`, grant names, and repo. Later `settings` and the team lead figures | E1, E7, E4 |
| `POST /api/item` | Allow starts a held team lead. Allow sends for a gate item only | E1, E5 |
| `POST /api/answer` | Takes `itemNumber` for an item answer | E5 |
| `GET /api/items/closed` | Closed item records, newest first | E5 |
| `POST /api/settings` | Saves the config file, all or nothing. Refuses a changed file | E4 |
| `GET /api/day/<date>` | One day report | E6 |
| `GET /api/conversation/<id>?ownAfter=<n>` | Adds the session entries of a team lead | E7 |
| `POST /api/team-file`, `/confirm` | Card and hash, then the start | E9 |

New host flags: `--config <file>` and `--report-at HH:MM`.
`--team-leads ssh:<name>` also needs `--sandbox`, as `local` does today.

## Data

| Data | Change | Writer | Epic |
|---|---|---|---|
| `priority.held_start` (new) | A start that waits for a press | Host | E1 |
| `priority.attention_item` | `kind`, and a grant item with no team lead | Host | E1, E5 |
| `priority.team_lead_records` | `grantRule`, `noRestart`, `model`, and later fields | Host | E2, E3 |
| `priority.authorization_record` | `text`, `lostAt` | Host | E3 |
| `priority.closed_item`, `priority.escalation_cursor` (new) | Closed records | Host | E5 |
| `priority.board_send`, `priority.day_report` (new) | Board sends and stored reports | Host | E6 |
| `priority.yaml`, or the file of `--config` (new) | Models and repos, shared across hosts | The engineer and the web gateway | E4 |
| `<store>.config-changes.jsonl` (new) | One line for each save | Web gateway | E4 |
| `<jobsRoot>/.host/` (new) | The rolling digest of each lead (E0), and copies of session files for `priority read` (E2) | Host | E0, E2 |
| Lead threads in the Board documents (new) | Each steer, report, and stop of one team lead | Host | E0 |

The newest stop of a team lead stays in `priority.waiting_leads`. No second copy
of it appears in the team lead record.

## Flow

0. **Stop and steer (E0).** At a stop, the host posts the last response to the lead
   thread and gives it to the orchestrator. The reading follows. A steer goes to
   the lead thread and to the lead, by name.
1. **Grant.** The host reads the message that started the turn. A task inside it
   starts at once. A task outside it opens a grant item. A press on the page, or
   `/allow <code>` on Telegram, decides.
2. **Repo job.** The host updates its own mirror. It clones the mirror into the
   job folder. The team lead never sees the mirror.
3. **Restart.** The host loads each record. A record with no grant mark loses its
   names. The host reads each session file safely, admits a stop that it missed
   once, and reports a lost steer once.
4. **Steer to a stopped team lead.** The host stops its old processes, checks the
   saved model, starts it, and sends once.
5. **Ask and close.** Each question is one item. It closes with one reason, and a
   closed record stays.

## Boundary edges

The record is `docs/architecture/contexts/cobuilder-priority/boundary.yaml`. Each
slice that adds a module or an edge updates it.

| New edge | From | To |
|---|---|---|
| Held start | `engineer_channels/engineer_press.ts` | `goal_delivery/held_start.ts` |
| Inspector folder | `workspace_inspection/` | the route port in `stop_delivery/` |
| Safe read | `transcript_lookup/`, `steer_delivery/`, `conversation_view/` | `stop_delivery/session_read.ts` |
| Config | `team_lead_oversight/`, `engineer_channels/`, `model_settings/` | `host_config/` |
| Report | `engineer_channels/` | `day_report/` |
| Check | `team_lead_oversight/` | `done_check/` |
| Team file | `engineer_channels/` | `team_file/` |

No new edge reaches `plugins/`, `priority-dev/src`, or another host.

## External

- `git`, `bwrap`, `dd`, and `/proc` on the team lead machine.
- The model list and session figures of the coding harness, through its adapter.
- The Telegram Bot API, as today. It keeps an update for 24 hours at most.
- The package `yaml`, as a direct dependency of the host.
- No new secret. No new model call for a report, a status, or a check.

## Limits

- A studio stop ends each team lead process and each running command. It can lose
  the last writes. An item can then be open again, and a message can go twice.
- A studio that stays stopped for more than 24 hours loses the Telegram messages
  that you sent to it.
- A team lead with a token can still push code that a later job runs. The clone
  does not stop that.
- A planted text can still shape the task of a team lead that gets a name from
  your message. The network stays open.
- Each repo job holds a full copy of its repo. Nothing removes old job folders.
- A restart loses a queued steer.
