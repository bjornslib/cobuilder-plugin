# Product: openrig-borrowings

Grounded in `docs/architecture/designs/openrig-borrowings/intent.json`, ADR-0059,
and ADR-0060. This document covers epics E0 to E8 of this program. It starts from
the end state of board E8 and E9 of `priority-dev-board`. The facts come from
reading the code of this branch and the board plans on 2026-12-27. No host ran for
this plan.

Board slices 32 and 33 ran on the studio. Board slice 34 is committed and not
scored. Board slices 26 to 31 and 35 to 38 are not built. This branch holds the
grant fix of epic E0, with gaps. Slice 1 closes them.

## Problem

After board E8 and E9, each agent starts from a role prompt, and the team runs on
the studio with your laptop closed. The host saves a record of each team lead, and
a tool starts a stopped one again. These faults are left.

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
- You set a model or a repo with a command line flag only.
- You cannot give a colleague the set up of a job.

## Success metric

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
shows why. A daily report tells you what ran and what was sent without you.

## Screens

The page has the tabs Work, Conversations, and Board. These epics add the tabs Day
report and Settings. They also add a grant item, a closed
list, a team lead view, and a team file dialog. See `interaction-design.md`.

## Order

Security comes first: E0, then E8. E8 now holds the safe session read. Then come
E1, E7, E2, E3, E4, E5, and E6.

## Questions for this gate

Each has a proposal. With no answer, nothing is built from this plan.

1. Should a reply or a steer of the orchestrator to a stopped team lead start it
   at once? Proposal: yes. A Board post that only names it does not start it. Nor
   does a blocker answer. The orchestrator then gets one message (slice 8).
2. After a restart, a stopped team lead shows `lost link` until something starts
   it. Should it keep that word? Proposal: yes. The word needs a state read that
   the page gets in slice 21.
3. **The grant rule.** A new team lead gets only what the message that started the
   turn names. Each other case waits for a press by you. A forwarded or bot message
   is never your input. Proposal: yes. Slices 1 and 2 build it.
   - A second lead after the first one stops needs a press. The scenario
     `peer-thread.json` does this. Today the grant fix already refuses it.
   - A name that you typed before the upgrade, or gave with `--team-lead-task`,
     needs a press.
   - A name in a message that you send while the orchestrator works needs a press.
   - The built code lets each name that you typed before stay usable in a turn
     that you start. ADR-0059 states both, and records that one orchestrator may
     use the access of another. Under this rule, that use needs a press.

   This proposal narrows the hole and does not close it. Text that arrives during
   the turn can still misuse a name that your starting message gives. Only a
   press for each new team lead that gets a secret or a repo closes it, since
   you then see the task. If you choose that form, slices 1 and 2 become one.

   Neither form stops this. A misled orchestrator can reply to a team lead that
   already holds a secret, with no press, while the answer switch is on (rule
   `orchestrator-reply`).
4. May a press give a name that you never typed? Proposal: yes, for any name that
   the vault holds. The item then says "you never named it".
5. `--team-leads local` needs `--sandbox` today. Must `ssh:<name>` need it too?
   Proposal: yes. Without it, a team lead and the inspector can read the vault.
6. What happens to repo jobs and records from before the fixes? Proposal: an old
   repo job does not start again. Each other old record starts with no secret.
7. The studio stops itself when idle (board slice 37). What happens to a day report
   whose time passes while it is stopped? Proposal: the host sends it at the next
   start. A report never keeps the studio awake.
8. Each studio start would open one silent stop item for each team lead that is not
   done. Proposal: a team lead gives no silent item until it runs again.
9. A grant item or a question can wait for you while no team lead waits. The
   studio then stops after 2 hours. Should an open item of these kinds hold it
   awake for up to 8 hours, as a waiting team lead does? Proposal: yes, in slice
   15. It adds to the sleep rule of ADR-0057, and it can cost money.
10. Telegram keeps a message for 24 hours at most. A studio that stays stopped for
    longer loses the messages that you sent to it. Is that acceptable? Proposal:
    yes, and add no slice. Start the studio with the command of board slice 38
    before the day ends.
11. May Telegram press a grant item? Proposal: yes, with `/allow <code>`, in slice
    2. A forwarded or bot message presses nothing. Other item kinds get no
    Telegram press. Without it, you need the tunnel from your laptop for each
    grant, which board E9 works to avoid. The bot sends the code only when
    it knows a chat: the one that started the turn, or your all-jobs chat.
12. The page token. A team lead sandbox shares the network of the host, and a team
    lead can live about 30 seconds after a host crash. The open page sends its
    token on each poll. A team lead can then bind the port and get the token. This
    is inference, and nobody ran it. Proposal: serve the page on a Unix socket
    outside each sandbox, and let the ssh tunnel forward to it, in board slice 38.
    If you do not take it there, slice 4 adds it. Nobody checked that the ssh
    tunnel of the studio forwards to a Unix socket.

## Defaults that carry over

You agreed with these on 2026-12-27 on the earlier design. This plan keeps them.

| Choice | Default |
|---|---|
| Silent stop time | 30 minutes, fixed |
| Day report time | The `--report-at` flag, in host local time |
| Day report send | With no `--telegram-all-jobs`, each allowed sender gets it. A crash during a send gives no resend |
| Team file confirm | It grants the repo and the secrets on the card. A repo in the Settings list does not count |
| Telegram answer | `#N` and your words. A forwarded message answers no item |
| Team file fields | Only `version`, `name`, and `goal` are required |
| Page | Proposals P1 and P3 to P11 of the interaction design, with no phone layout |
| Team leads list | A team lead never leaves it |
