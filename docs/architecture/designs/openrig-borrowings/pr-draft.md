## Problem

The engineer cannot see a team lead's own work and gets no daily account. A studio
stop or a host restart can leave work that no one read. A question to him can
scroll away. He cannot share the setup of a job. One team lead can reach what
belongs to another, and to the host.

## Why this approach

The plan starts from the end state of board E8 and E9. The host there keeps team
lead records, stops, steers, presses, and items. A fold over records gives the
daily report and the views with no new model call. A closed team file shares a
goal and names, never policy, values, or commands.

## Proposed epics

0. `named-grants`: a new team lead gets a secret or the GitHub token only when
   your starting message names it, or you press.
8. `lead-isolation`: no team lead reaches another or the host through a mirror, a
   folder, a link, an old record, or the page port. It comes after epic 0.
1. `team-lead-state`: a restart keeps every team lead on its model, and a steer
   starts it.
7. `web-settings`: one config file sets the models and repos on every host, and the
   web page edits it.
2. `engineer-asks`: each question is an item that closes with one reason, with a
   closed record.
3. `day-report`: a daily report built by code, on the web page and Telegram.
4. `team-lead-view`: the team lead's own session, and a state with its age.
5. `done-check`: a host check for "met", the goal text on each stop, and one report
   of a silent stop.
6. `team-file`: a closed team file with a card before start.

## Fix first

A turn that the engineer starts can still use a secret name that he typed before.
Repo jobs share one mirror that each team lead can write. With team leads on the
machine of the host, a link or a folder that a team lead controls can reach the
files of the host.

## Proposed glossary terms

`Day report`, `Closing reason`, `Done check`, `Silent stop`, and `Team file` are
in `DDD-VOCABULARY.md`. The plan proposes `Grant item`, `Held start`, `Job clone`,
`Config file`, and `Page socket`. `Config file` replaces `Web settings`.

## Alternatives considered

See `intent.json` and ADR-0059.

## Out of scope

- Agent-to-agent messages (ADR-0056 covers them).
- More autonomy for the orchestrator model while its score is under 0.60.
- A public registry, bundles, or a model-written summary.

## How this was tested

Design-stage checks, a reading of the code, and restart tests of `pi --mode rpc`
with a stub model. No host or OpenRig process ran.

## Where to focus

Whether a restored team lead gets the same grants and the same model. Whether a
file of a team lead can still reach a file of the host. Whether each view fails
visibly on an unreadable source.
