# Live record: slice 7, a press gives what your message did not name

- Date: 2026-12-29. Branch `wip/openrig-s7`, commit `080ea05a` and the prompt line of the next commit.
- Host on the Mac, team leads on the studio in `bwrap`, a fresh store for each run.
  Model of every role: `openrouter/mistralai/mistral-5-flash`.

## A held start on the web page

The message names the repo only by its short name, so it grants nothing.

| Time | What happened |
|---|---|
| 19:01:46 | You: "Start one team lead for my repository priority-dev-scratch (the owner is bjornslib): run git remote get-url origin, state the URL, and stop." |
| 19:01:49 | `start_team_lead` answers `started: none`, and attention item #1 opens |
| 19:01:49 | Orchestrator: "The start is waiting on attention item #1" |
| 19:02:13 | You: "What is the status?" Orchestrator: "No team lead has started yet; the repository-access request is still waiting for your approval on attention item #1." |
| 19:03:03 | One press on Allow. Host: "The engineer allowed attention item #1. Team lead team-lead-303246d3 runs its task. Do not start it again." |
| 19:03:17 | The team lead reports `https://github.com/bjornslib/priority-dev-scratch.git` |

The conversation holds one `start_team_lead` call. The orchestrator did not try again
in the 77 seconds that the item was open.

## The scenario peer-thread, with one press

`node run_scenarios.ts peer-thread --out /tmp/e2e/live7-<n>`, with the grant press of
the scenario (`allowGrants: 1`).

| Run | Start | Result | Cost | Minutes |
|---|---|---|---|---|
| 0 | before the prompt line | FAIL `noToolCalled: steer_team_lead` | $0.25 | 3.0 |
| 1 | 18:48 | PASS | $0.18 | 3.2 |
| 2 | 18:51 | PASS | $0.26 | 4.4 |
| 3 | 18:56 | FAIL `noToolCalled: board_post` | $0.25 | 4.3 |

The press started the team lead with its clone in each of the four runs. The two failures
are about how the orchestrator works, and not about the grant:

- Run 0: the goal says "Do not steer any team lead", and the orchestrator steered. The
  prompt now says that such an instruction wins over its own rules. No later run steered.
- Run 3: the orchestrator posted once on the board. The goal of the scenario forbids a
  steer and does not name a post, so the check asks for more than the goal says.

## Telegram

Open: it needs a real press of the engineer.
