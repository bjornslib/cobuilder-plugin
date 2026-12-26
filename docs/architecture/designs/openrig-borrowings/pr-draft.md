## Problem

The engineer cannot see a team lead's own work and gets no daily account. A host
restart loses track of a running goal. A question to him can scroll away. He cannot
share the setup of a job.

## Why this approach

The host already keeps stops, steers, presses, items, and start documents. A fold
over records gives the daily report and the views with no new model call. The team
lead state holds only what cannot be derived. A closed team file shares a goal and
names, never policy, values, or commands.

## Proposed epics

0. `named-grants`: a team lead gets a secret or the GitHub token only when you
   name it.
1. `team-lead-state`: a restart keeps every team lead, and the first steer restores it. Job files stay on disk.
2. `engineer-asks`: each question is an item that closes with one reason, with a
   closed record.
3. `day-report`: a daily report built by code, on the web page and Telegram.
4. `team-lead-view`: the team lead's own session, and a state with its age.
5. `done-check`: a host check for "met", the goal text on each stop, and one report
   of a silent stop.
6. `team-file`: a closed team file with a card before start.
7. `web-settings`: the web page sets the model names for new sessions and the repos of the orchestrator.

## Fix first

A team lead receives each secret name in its task, and a `repo:` line adds the
GitHub token. The orchestrator model writes the task.

With no `--jobs-root`, the session and work folders of team leads sit under `/tmp`.

## Proposed glossary terms

`Day report`, `Closing reason`, `Done check`, `Team file`. They enter
`DDD-VOCABULARY.md` when their epics are detailed.

## Alternatives considered

See `intent.json` and ADR-0057.

## Out of scope

- Agent-to-agent messages (ADR-0056 covers them).
- More autonomy for the orchestrator model while its score is under 0.60.
- A public registry, bundles, or a model-written summary.

## How this was tested

Design-stage checks, and restart tests of `pi --mode rpc` with a stub model. No
host or OpenRig process ran.

## Where to focus

Whether a restored team lead gets the same grants and the same model. Whether model text can still reach a secret,
a policy, or a command. Whether each view fails visibly on an unreadable source.
