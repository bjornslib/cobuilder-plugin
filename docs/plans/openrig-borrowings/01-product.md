# Product: openrig-borrowings

Grounded in `docs/architecture/designs/openrig-borrowings/intent.json`, ADR-0059,
and ADR-0060. This document covers epics E0 to E9 of this program. ADR-0065 decides
epic E9, which came on 2026-12-29 after a live test. The plan starts from
the end state of board E8 and E9 of `priority-dev-board`. The facts come from
reading the code of this branch and the board plans on 2026-12-27. No host ran for
this plan.

Board slices 32 to 35 are done. Board slices 26 to 31 and 36 to 38 are not built. This branch holds the
grant fix of epic E0, with gaps. Slice 1 closes them.

## Problem

After board E8 and E9, each agent starts from a role prompt, and the team runs on
the studio with your laptop closed. The host saves a record of each team lead, and
a tool starts a stopped one again. These faults are left.

**How an orchestrator and its team leads talk (E9)**

- A slow reading drops the stop of a team lead, and nobody hears of it.
- With no reading, no steer reaches the lead, also after you press Allow.
- The orchestrator has the board address of the lead, and nothing tells it that a
  post there wakes the lead.
- A long run gets no assessment. That was 52 of 224 recent stops.
- Counts stop messages: 50 wakes a day, 10 steers an hour, 30 calls a minute.
- You cannot read the exchange of an orchestrator and a lead in one place.

**Who gets a secret**

- A Board notice can reach the orchestrator in a turn that you started. It can
  make a new team lead take a name that you gave earlier.
- A forwarded Telegram message, or a bot message, counts as your input. It can
  start a team lead with a name that you gave earlier.
- A tool result can do the same. So can a refused start that runs again when you
  type "thanks".
- A blocker of a team lead is one more post that a model wrote.

**What one team lead can do to another**

- Repo jobs share one mirror that each team lead can write. A git hook there can
  read the secret of a later team lead.
- `inspect_workspace` reads the folder that the session file names. A team lead
  can rewrite that name.
- A record from before the grant rule can hold a name that only a model wrote. A
  restart uses it.
- A team lead can put a link where its session file is. The host then reads any
  file that the host user can read.
- The team now runs on the machine of the host. So the last two faults can reach
  the store, the page token, `.env`, and the vault.

**What you cannot see or set**

- A steer of the orchestrator to a stopped team lead fails. Only your press
  starts one (board slice 36).
- A team lead that starts again uses the model that the host has now.
- A stop that the host did not read before it ended is never read. A lost steer is
  not reported. The same task can start a second team lead.
- A question to you can scroll away, and it closes with no stated reason.
- No report says what happened in a day. You cannot read what a team lead did.
- A team lead can say done when a check would fail.
- You set a model with a flag or a variable on each host, and no setting lists
  your repos.
- You cannot give a colleague the set up of a job.

## Success metric

- An orchestrator reaches each team lead of its ensemble with no press from you,
  also when the reading failed. Target: 19 of 20 blind runs.
- A team lead gets a secret or a repo only from your starting message, a press, or
  the command line. Target: every start.
- No team lead reads a file that another team lead can change in a shared place.
  Target: every repo job.
- After a host restart or a studio stop, each started team lead takes a steer on
  its own session and model. Target: all of them.
- Each closed question shows one reason. Target: all of them.

The tests of each slice measure these. Slice 11 measures the third one on the
studio.

## Announcement: the blog post before the feature

A team lead now gets only what your message names. When the orchestrator asks for
more, the page shows you the task and the names, and you press Allow or Deny. You
can also send `/allow` with the code on Telegram. Each
repo job has its own clone. Your team leads come through a restart or a studio
stop, and a steer wakes a stopped one. Every question stays on the page until it closes, and the page
shows why. A daily report tells you what ran and what was sent without you. One
config file sets the models and repos on every host.

## Screens

The page has the tabs Work, Conversations, and Board. These epics add the tabs Day
report and Settings. The Settings tab edits the config file. They also add a grant item, a closed
list, a team lead view, and a team file dialog. See `interaction-design.md`.

## Order

E9 comes first, so that you can test working software again after its slice 29.
Then comes security: E0, then E8, which holds the safe session read. Then come E1,
E7, E2, E3, E4, E5, and E6. The faults that E0 and E8 close stay open until then.

## Decisions

The engineer decided these on 2026-12-29, for epic E9.

| Topic | Decision | Slices |
|---|---|---|
| Digest | It runs while the lead works, and it has no upper size or time | 31 |
| Channel | The orchestrator and its team leads talk on the board, where you can read it | 28, 29 |
| Who may instruct | The chief orchestrator instructs the other orchestrators. An orchestrator instructs its ensemble | 28 |
| Between team leads | They coordinate. A change of plan needs the approval of the orchestrator of the ensemble | 28 |
| Upper limits | None of our own. Agents can send tens of thousands of messages an hour | 28, 30 |

The engineer decided these on 2026-12-27.

| Topic | Decision | Slices |
|---|---|---|
| Stopped team lead | A reply or a steer of the orchestrator starts it. A Board post or a blocker answer does not, and the orchestrator gets one message | 8 |
| `lost link` | A stopped team lead that was not done shows it after a restart until something starts it. A done one shows `done` | 21 |
| Grant rule | A new team lead gets a secret or a repo with no press only when the starting message names it. Each other case waits for a press | 1, 2 |
| Forwarded or bot message | It is never your input | 1 |
| Name that you never typed | A press can give it, when the vault holds it | 2 |
| Sandbox | A host with team leads over ssh needs `--sandbox`, as `local` does today | 4 |
| Old records | An old repo job does not start again. Each other old record starts with no secret | 6 |
| Late day report | The host sends it at the next start. A report never keeps the studio awake | 19 |
| Silent stop after a start | A team lead gives no silent item until it runs again | 24 |
| Open item and sleep | An open grant or question item holds the studio awake for up to 8 hours. It can cost money | 15 |
| Telegram and a stopped studio | Messages older than 24 hours are lost. No slice. Start the studio with the command of board slice 38 before the day ends | none |
| Telegram press | `/allow <code>` presses a grant item. Other item kinds get no Telegram press | 2 |
| Page | It listens on a Unix socket. Board slice 38 plans it, so this program does not | none |
| Config file | One YAML file holds the models and repos, and every host can share it | 12 to 14 |

The grant rule has two gaps, and you accepted them:

- Text that arrives during the turn can still misuse a name that your starting
  message gives.
- A misled orchestrator can reply to a team lead that already holds a secret, with
  no press, while the answer switch is on (rule `orchestrator-reply`).

The rule also asks for a press in these cases:

- A second team lead after the first one stops. The scenario `peer-thread.json`
  does this, and the grant fix already refuses it today.
- A name that you typed before the upgrade, or gave with `--team-lead-task`.
- A name in a message that you send while the orchestrator works.

## Defaults that carry over

You agreed with these on 2026-12-27 on the earlier design. This plan keeps them.

| Choice | Default |
|---|---|
| Silent stop time | 30 minutes, fixed |
| Day report time | The `--report-at` flag, in host local time |
| Day report send | With no `--telegram-all-jobs`, each allowed sender gets it. A crash during a send gives no resend |
| Team file confirm | It grants the repo and the secrets on the card. A repo in the config list does not count |
| Telegram answer | `#N` and your words. A forwarded message answers no item |
| Team file fields | Only `version`, `name`, and `goal` are required |
| Page | Choices P1 and P3 to P11 of the interaction design, with no phone layout |
| Team leads list | A team lead never leaves it |
