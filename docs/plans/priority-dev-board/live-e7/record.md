# Live record: epic E7, the peer thread proof

Date: 2026-12-22. Code: `f5a9103b`. Command:

```sh
PRIORITY_VAULT_DIR=<vault on the studio> node run_scenarios.ts peer-thread --out <dir>
```

The run passed: 6.8 minutes, $0.17. `peer-thread.md` holds each check.

## What it shows

- Two team leads, each with a checkout of `bjornslib/priority-dev-scratch`. Both
  state the origin URL in `peer-thread.recording.json`.
- One thread in channel `e7`: the blocker by one lead, the reply by the other.
  The `peerReply` check names both authors and quotes both posts.
- The orchestrator called no `steer_team_lead` and no `board_post`. So the
  exchange went through the host's fixed line only.

## Earlier runs of the same scenario

| Run | Result | What it showed |
|---|---|---|
| 1 | passed | The files did not name the authors |
| 2 | passed | No lead had a checkout: the orchestrator left the `repo:` word out of the tasks. It also called `steer_team_lead`, so the wake path was not proven |
| 3 | passed | This record, with both gaps closed by two more checks |

## Limits

- The orchestrator writes the first lead's address into the second task. A lead
  cannot list the other leads (E8).
- The orchestrator called `restart_team_lead` once. The call sends nothing to a lead.
