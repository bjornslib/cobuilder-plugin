# Architecture: openrig-borrowings, epics E0 and E1

Grounded in `contracts.md` and `intent.json` of the design, and in ADR-0054,
ADR-0056, and ADR-0057. All paths start at `priority-dev/hosts/durable/`.

## Fit

| Module | Role today | Change |
|---|---|---|
| `secret_sharing/` | Adds each secret name of the task and of the input. The launch script mounts `/tmp` in memory | A new rule decides the grant from your input only. The script binds the job `tmp` folder at `/tmp` |
| `team_lead_oversight/oversight_host.ts` | Keeps team leads in memory | Saves at each start and stop. Restores when the host opens |
| `stop_delivery/rpc_team_lead_route.ts` | One Pi process for each team lead, in a `Map` | Marks each process. Knows a restored team lead with no process, and starts it at the first steer. Ends each Pi cleanly at a host stop |
| `goal_delivery/start_team_lead_tool.ts` | Repeats of a task are remembered in memory | Also reads the stored start, so a repeat after a restart starts nothing |
| `engineer_channels/` | The answer box quotes the steer text into your message. The page status comes from the last Reading. Session files sit under `/tmp` with no `--jobs-root` | An answer quotes no item text. `lost link` when no process runs. The CLI start flag skips a saved task. Team leads need `--jobs-root` |
| `team_lead_state/` (new) | None | The one place that saves and restores team lead state |
| `stop_delivery/`, `transcript_lookup/`, `steer_delivery/` | Each runs `cat` on the session file outside the sandbox, and a team lead can replace that file with a link | One safe read refuses a link. `priority read` gets a copy that no team lead can write |

## Endpoints

None. `GET /api/state` keeps its shape. The status `lost link` gets its first use.

## Data

One new Durable document, `priority.team_leads`, of session scope, in the host
store. It holds one entry for each team lead: the task, the session file, the
work folder, the secret names, the repo mirror, the model that the host chose at
the start, the newest stop, the steers sent since that stop, and the times. It holds names and paths, and never a secret value. The host passes
each text through the redactor before the write. The existing
`priority.team_lead_start` documents stay.

## Flow

1. **Start.** The orchestrator calls `start_team_lead`. The host checks the grant.
   The route describes the team lead. The host saves it. The route starts Pi and
   sends the task.
2. **Stop.** The route reports `agent_settled`. The host reads the stop. The host
   saves the newest Reading. Then it admits the `child.reading` input.
3. **Restart.** The host opens the store. It reads `priority.team_leads`. It
   stops each process that carries the mark of a saved team lead. The route
   adopts each team lead with no process. For each one, the host checks for work
   that the store does not hold, and for sent steers that the session file does
   not hold.
4. **Steer to an adopted team lead.** The route stops each marked process again.
   It checks that the model list holds the exact saved model. It starts Pi with
   the saved secret names, mirror, provider, and model. It checks the model. It
   sends the text.
5. **Host stop.** The route closes the input of each Pi and waits for it to end.

## External

- `pi --mode rpc --session <file>` on the team lead machine, through pi-env.
- A scan of `/proc` on that machine, for processes that carry the mark
  `PRIORITY_TEAM_LEAD=<childId>`.
- The vault files, read at each start and restore. No new variable or webhook.

## Limits

- A restore uses the launch settings of the host that runs now, such as the
  sandbox and `--pi-arg`. Only the values of one team lead are saved.
- A steer that Pi had only queued is lost when Pi dies. The restore reports it,
  and keeps its authorization record.
- A running command is lost. Temporary files stay in the job folder.
- Nothing removes old job folders.
- A restart that loses the job folders on the team lead machine cannot restore.
  The team lead then shows `lost link`, and a steer says why.
