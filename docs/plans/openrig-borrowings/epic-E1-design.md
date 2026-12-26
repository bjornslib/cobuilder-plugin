# Epic Technical Solution Design: E1, team lead state

Feature: openrig-borrowings
Epic ID: E1

## Scope and Intent

The host saves the state of each team lead in one place, in one way, and restores
it with one function. A restart, a dead Pi process, and a first start all use the
same description of a team lead. The epic does not add a new status, an "End"
control, or an agent-to-agent channel.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

- New: `team_lead_state/team_lead_state.ts`, `team_lead_state/restore_team_leads.ts`,
  and their tests.
- Changed: `stop_delivery/team_lead_route.ts`, `stop_delivery/rpc_team_lead_route.ts`,
  `stop_delivery/child_reading.ts`, `team_lead_oversight/oversight_host.ts`,
  `goal_delivery/start_team_lead_tool.ts`, `engineer_channels/web_page_state.ts`,
  `engineer_channels/web_page_host.ts`, `scenario_replay/replay_route.ts`,
  `steer_delivery/authorization_record.ts`, `steer_delivery/steer_team_lead_tool.ts`,
  `secret_sharing/team_lead_launch.sh`, `team_lead_sandbox/sandbox_argv.ts`,
  `test_support/oversight_modules.ts`.
- New for the model check: `stop_delivery/model_check.ts`.
- New for the safe read: `stop_delivery/session_read.ts`. Changed with it:
  `transcript_lookup/session_transcript_tool.ts` and
  `steer_delivery/steer_sent_once.ts`.

## Types & Signatures

See `03-program-design.md`. The one saved shape is `TeamLeadState`. It extends
`LeadDescriptor`, which the route builds at a start and reads at a restore. So the
same data starts and restores a team lead.

The document `priority.team_leads` holds `{ leads: Record<childId, TeamLeadState> }`.
`saveTeamLead` replaces one entry in one commit. `removeTeamLead` removes the
entry of a start that failed. `readTeamLeads` returns the entries in start order.

## Slice Decomposition

1. **Slice 7** comes first in this epic: one safe read of a session file. It
   needs nothing from this epic.
2. **Slice 2** saves and lists: document, the model chosen at start, save at start
   and stop, restore into memory and route, `running` status, stored-start check,
   CLI flag.
3. **Slice 3** wakes: mark and stop, start at the first steer, exact model check,
   stated reason on failure, and clean close at a host stop. It needs slice 2.
4. **Slice 4** catches up: resume point, missed stop, cut off run, lost steer with
   its record kept. It needs slice 3.
5. **Slice 5** keeps job files on disk: required jobs root and a job `/tmp`. It
   needs slice 2.
6. **Slice 6** reports from the real machine. It needs slices 4 and 5 and the
   Lightning studio.

## Test Plan

Tests use a killed host process, as `conversation_host/host_restart.test.ts` does,
a fake `openProcess`, and a scripted model. No test uses the network. Each slice
test file is named in the test plan of `03-program-design.md`.

The restart test of slice 2 kills a real child process with `SIGKILL` and opens the
same store again. A test that only closes the host does not count.

## Risks & Open Questions

- A second restart while a Pi still runs: the stop by mark must run before every
  start at a restore, also when the store says no process exists.
- The mark holds the full team lead id, which holds a random UUID, so it matches
  one team lead only. A command that clears its environment escapes it.
- The stop needs a `/proc` file system. A team lead machine without one cannot
  use it.
- A job `tmp` folder on disk keeps stale lock files and sockets of dead
  processes. A tool may then report a lock that no process holds.
- The document is rewritten at each stop. It holds no long text except the task.
- Restored entries of a team lead whose job folders are gone stay in the list.
  They show `lost link`. Removing them is a later decision.
- The board design (ADR-0056) keys a seat by the team lead id. A restore keeps the
  id, so the seat stays.
