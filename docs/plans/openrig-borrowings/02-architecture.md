# Architecture: openrig-borrowings, epics E0 and E1

Grounded in `contracts.md` and `intent.json` of the design, and in ADR-0054,
ADR-0056, and ADR-0057. All paths start at `priority-dev/hosts/durable/`.

## Fit

| Module | Role today | Change |
|---|---|---|
| `secret_sharing/` | Adds each secret name of the task and of the input | A new rule decides the grant from your input only |
| `team_lead_oversight/oversight_host.ts` | Keeps team leads in memory | Saves at each start and stop. Restores when the host opens |
| `stop_delivery/rpc_team_lead_route.ts` | One Pi process for each team lead, in a `Map` | Knows a restored team lead with no process, and starts it at the first steer |
| `goal_delivery/start_team_lead_tool.ts` | Repeats of a task are remembered in memory | Also reads the stored start, so a repeat after a restart starts nothing |
| `engineer_channels/` | The page status comes from the last Reading | `lost link` when no process runs. The CLI start flag skips a saved task |
| `team_lead_state/` (new) | None | The one place that saves and restores team lead state |

## Endpoints

None. `GET /api/state` keeps its shape. The status `lost link` gets its first use.

## Data

One new Durable document, `priority.team_leads`, of session scope, in the host
store. It holds one entry for each team lead: the task, the session file, the
work folder, the secret names, the repo mirror, the model, the newest stop, and
the times. It holds names and paths, and never a secret value. The host passes
each text through the redactor before the write. The existing
`priority.team_lead_start` documents stay.

## Flow

1. **Start.** The orchestrator calls `start_team_lead`. The host checks the grant.
   The route describes the team lead. The host saves it. The route starts Pi and
   sends the task.
2. **Stop.** The route reports `agent_settled`. The host reads the stop. The host
   saves the newest Reading. Then it admits the `child.reading` input.
3. **Restart.** The host opens the store. It reads `priority.team_leads`. The
   route adopts each team lead with no process. For each one, the host checks for
   work that the store does not hold yet.
4. **Steer to an adopted team lead.** The route stops any Pi that still holds the
   session file. It starts Pi with the saved secret names and mirror. It checks
   the model. It sends the text.

## External

- `pi --mode rpc --session <file>` on the team lead machine, through pi-env.
- `pkill` on that machine, for a Pi that outlived its host.
- The vault files, read at each start and restore. No new variable or webhook.

## Limits

- A restore uses the launch settings of the host that runs now, such as the
  sandbox and `--pi-arg`. Only the values of one team lead are saved.
- A restart that loses the job folders on the team lead machine cannot restore.
  The team lead then shows `lost link`, and a steer says why.
