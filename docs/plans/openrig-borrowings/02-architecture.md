# Architecture: openrig-borrowings on the board branch

Grounded in `contracts.md` of the design, in ADR-0054 to ADR-0060, and in the
board plans for E8 and E9. All paths start at `priority-dev/hosts/durable/`.

## What the board plan changes under this plan

The board plan builds these before this plan starts. Each row names the code that
this plan then uses.

| Board slice | What it gives | Slices here that need it |
|---|---|---|
| 27 | The orchestrator prompt from `priority-dev/agents/orchestrator.md`, set at each start | 1, 12, 23 |
| 29 | A reply in a blocker thread wakes its raiser | 1 |
| 33 | `team_lead_machine/`, `--team-leads local` or `ssh:<name>`, `--home` | 1, 3, 7, 8, 10, 12, 22 |
| 34 | `coding_harness/`, with each Pi flag, line, and session parser | 3, 4, 6, 7, 8, 9, 12, 14, 17, 20, 21 |
| 35 | The host starts with the studio | 9, 11 |
| 36 | An Allow press starts a stopped team lead, then sends once | 2, 5, 8, 15, 16 |
| 37 | The idle studio stops itself, with a sleep rule that reads open items | 15, 16, 19, 24 |

After board slice 34, a Pi fact goes only in `coding_harness/pi/`. Board slice 34
as designed gives the adapter `session.workFolder(header)`. That member reads the
folder from a file that the team lead writes. Slice 4 removes it.

## Fit

| Module | Role after the board plan | Change | Epic |
|---|---|---|---|
| `secret_sharing/` | Grant rule (E0), narrowed launch | Names from the starting message only. A read-only bind for git | E0, E8 |
| `engineer_channels/` | Web page, gateways, presses | Forwarded messages are not his. Grant press. New routes and tabs | E0, all |
| `goal_delivery/` | `start_team_lead` | Held start. A repeat of a stored start starts nothing | E0 |
| `repo_workspace/` | Shared mirror and worktrees | Host-only mirror, one clone for each job | E8 |
| `workspace_inspection/` | Folder from the session header | Folder from the host | E8 |
| `team_lead_registry/` | Team lead record and restart | Grant mark, model, catch-up after a restart | E8, E1 |
| `stop_delivery/` | Route, stop read | Safe session read, mark and stop, model check, exit signal, stats | E1, E2, E4 |
| `attention_notification/` | One open item for each held act | Item kinds, closing reasons, closed records, silent stop | E0, E2, E5 |
| `conversation_view/` | Orchestrator entries about a team lead | Own session entries | E4 |
| `model_settings/` | Model of each use | The settings file wins | E7 |
| `web_settings/` (new) | None | Settings file, model check, repo list | E7 |
| `day_report/` (new) | None | Folds records into one report, and sends it | E3 |
| `done_check/` (new) | None | Reads goal and check, and runs the check with no secrets | E5 |
| `team_file/` (new) | None | Closed team file, card, and confirm | E6 |

## Endpoints

Each route needs the page token.

| Route | Change | Epic |
|---|---|---|
| `GET /api/state` | Item `kind`, grant names, and repo. Later `settings` and the team lead figures | E0, E4, E7 |
| `POST /api/item` | Allow starts a held team lead. Allow sends for a gate item only | E0, E2 |
| `POST /api/answer` | Takes `itemNumber` for an item answer | E2 |
| `GET /api/items/closed` | Closed item records, newest first | E2 |
| `POST /api/settings` | Saves the web settings, all or nothing | E7 |
| `GET /api/day/<date>` | One day report | E3 |
| `GET /api/conversation/<id>?ownAfter=<n>` | Adds the session entries of a team lead | E4 |
| `POST /api/team-file`, `/confirm` | Card and hash, then the start | E6 |

New host flag: `--report-at HH:MM`. With team leads, `--sandbox` becomes required.

## Data

| Data | Change | Writer | Epic |
|---|---|---|---|
| `priority.held_start` (new) | A start that waits for a press | Host | E0 |
| `priority.attention_item` | `kind`, and a grant item with no team lead | Host | E0, E2 |
| `priority.team_lead_records` | `grantRule`, `noRestart`, `model`, and later fields | Host | E8, E1 |
| `priority.authorization_record` | `text`, `lostAt` | Host | E1 |
| `priority.closed_item`, `priority.escalation_cursor` (new) | Closed records | Host | E2 |
| `priority.board_send`, `priority.day_report` (new) | Board sends and stored reports | Host | E3 |
| `<store>.settings.json` and `.changes.jsonl` (new) | Models and repos | Web gateway only | E7 |
| `<jobsRoot>/.host/` (new) | Copies of session files for `priority read` | Host | E1 |

The newest stop of a team lead stays in `priority.waiting_leads`. No second copy
of it appears in the team lead record.

## Flow

1. **Grant.** The host reads the message that started the turn. A task inside it
   starts at once. A task outside it opens a grant item, and a press decides.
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
| Settings | `team_lead_oversight/`, `engineer_channels/` | `web_settings/` |
| Report | `engineer_channels/` | `day_report/` |
| Check | `team_lead_oversight/` | `done_check/` |
| Team file | `engineer_channels/` | `team_file/` |

No new edge reaches `plugins/`, `priority-dev/src`, or another host.

## External

- `git`, `bwrap`, `dd`, and `/proc` on the team lead machine.
- The model list and session figures of the coding harness, through its adapter.
- The Telegram Bot API, as today.
- No new secret. No new model call for a report, a status, or a check.

## Limits

- A team lead with a token can still push code that a later job runs. The clone
  does not stop that.
- A planted text can still shape the task of a team lead that gets a name from
  your message. The network stays open.
- Each repo job holds a full copy of its repo. Nothing removes old job folders.
- A restart loses a queued steer and a running command.
