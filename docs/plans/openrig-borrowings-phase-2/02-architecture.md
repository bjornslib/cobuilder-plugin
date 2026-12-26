# Architecture: openrig-borrowings, epics E7 and E2 to E6

Grounded in `contracts.md` of the design and in the epic designs. Where they
differ, the epic designs apply. All paths start at `priority-dev/hosts/durable/`.

## Fit

| Module | Role today | Change |
|---|---|---|
| `engineer_channels/` | Web page, web gateway, Telegram gateway | New views and routes, item answers by number, no forwarded Telegram message |
| `attention_notification/` | One open item for each blocked steer | Three kinds of item, closing reasons, a closed record, the silent stop |
| `team_lead_state/` (from E1) | Saves and restores team lead state | Adds the goal, the check and its result, the status, and the figures |
| `conversation_view/` | Orchestrator entries about a team lead | Adds the own session entries of a team lead |
| `secret_sharing/` | Narrowed launch of a team lead | Sub agent files |
| `stop_delivery/` | Reads stops and builds `child.reading` | Session stats, a read from a line number, an exit signal, the goal row |
| `web_settings/` (new) | None | Reads and writes the settings file, checks models and repos |
| `day_report/` (new) | None | Folds records into one report, and sends it |
| `done_check/` (new) | None | Reads goal and check, and runs the check with no secrets |
| `team_file/` (new) | None | Parses a closed team file and binds a card to its hash |

## Endpoints

Each route needs the page token.

| Route | Change | Epic |
|---|---|---|
| `GET /api/state` | Adds `settings` with its changes, and for each team lead the status, `since`, line, context, cost, open items, and `checkResult` | E7, E4, E5 |
| `POST /api/settings` | Saves the web settings, all or nothing | E7 |
| `POST /api/answer` | Takes `itemNumber` for an item answer. It drops a `childId` that the host did not start | E2 |
| `POST /api/item` | Allow sends for a gate item only. Deny and Dismiss close | E2 |
| `GET /api/items/closed` | Closed item records, newest first | E2 |
| `GET /api/day/<date>` | One day report: live for today, stored for a past date | E3 |
| `GET /api/conversation/<id>?ownAfter=<n>` | Adds `own`, the session entries of a team lead | E4 |
| `POST /api/team-file` | Parses `{ text }` and returns the card and its hash | E6 |
| `POST /api/team-file/confirm` | Starts the job when `{ text, hash }` matches | E6 |

New host flag: `--report-at HH:MM`.

## Data

| Data | Holds | Writer |
|---|---|---|
| `<store>.settings.json` and `.changes.jsonl` | Models, repos, one line for each save | Web gateway only |
| `priority.attention_item` | Kind `gate`, `question`, or `process-exit`, number, optional label "Silent stop" | Host |
| `priority.closed_item` | Item, reason, time, who, answer | Host |
| `priority.escalation_cursor` | The last entry that the watch read | Host |
| `priority.day_report`, `priority.day_report_clock` | Stored reports and their delivery | Host |
| Authorization record | Gains the steer `text`. `lostAt` comes from E1 | Host |
| `priority.team_leads` | Gains `closedAs`, `line`, `stats`, `goal`, `check`, `baseCommit`, `checkResult`, `silentReported` | Host |

## Flow

1. **Ask.** A blocked steer, an `Escalate:` answer, an ended team lead, or a
   silent stop opens one item. A press, an answer, or a fact closes it with one
   reason. The host writes a record and retires the item in one commit.
2. **Report.** A timer or a page request folds the records into one report. No
   model runs.
3. **Check.** At a stop that reads done, the host copies the work and runs the
   check in a sandbox with `env -i` and no secrets. The job shows met only when
   the check passed.
4. **Team file.** The page sends the file text. The host returns a card and a
   hash, and starts a team lead only on a confirm with that hash.

## Grant guard

No model text, team lead text, or file text grants a secret, a repo, a model, a
check, or a policy. Each epic design states its guard. The team file names a repo,
secrets, and a model, and your confirm on its card grants them.

## External

- `pi --list-models` and `get_session_stats` on the team lead machine. The stats
  command is in Pi 1.11.0. The Pi version on that machine is not known.
- The Telegram Bot API, as today.
- No new secret. No new model call for a report, a status, or a check.
- Some tests need Linux, `bwrap`, or `/proc`. The team lead machine is Linux.
