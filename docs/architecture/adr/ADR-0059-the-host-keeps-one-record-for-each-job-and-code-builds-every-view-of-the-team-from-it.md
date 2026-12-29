---
title: "ADR-0059: the host keeps one record for each job and code builds every view from it"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjoerns
id: ADR-0059
name: "The host keeps one record for each job and builds every view from it"
state: approved
groups: [priority-dev, observability]
approved_by: bjornslib
problem: "The engineer cannot see a team lead's own work, gets no daily account, loses track of a goal at a host restart, and cannot share the setup of a job."
decision: "The Durable host saves and restores each team lead state in one way, code builds every report and view from records, and a closed team file shares a goal and names without policy, values, or commands."
alternatives:
  - option: "Goal parcels: remove the host and keep each job as a file in its worktree."
    rejected_because: "It breaks the one-store, one-writer rule. A team lead could forge records in its own folder."
  - option: "Signed warrants and a hash-chained register for every act."
    rejected_because: "The model picks the clause it cites, and the only writer can rewrite the chain."
  - option: "One Markdown file for each job, written by the engineer and the host."
    rejected_because: "It has two writers, and a shared mount leaks one job into another."
  - option: "Goal capsules that replace the orchestrator wake path."
    rejected_because: "It rewrites the wake path of ADR-0054 before the simpler record exists."
  - option: "Copy the OpenRig Press, where agents write posts, journals, and a front page."
    rejected_because: "One orchestrator needs no layers, and the accuracy rule of the Press is prose only."
  - option: "Copy the OpenRig bundle, with permission posture, environment values, and start commands."
    rejected_because: "The file could widen permissions, run commands, and send a host key to a stranger."
  - option: "Keep the temporary files of a team lead in a memory folder, as the sandbox did before."
    rejected_because: "A restart loses long command output, sub agent transcripts, and sub agent worktrees."
  - option: "A press for each new team lead that gets a secret or a repo, also when the message names it."
    rejected_because: "The engineer chose the starting message rule, so a job that he asks for needs no press."
  - option: "A free-text standing mode in which an agent judges whether it may decide."
    rejected_because: "Only evaluate may allow an unpressed answer, and the orchestrator score is under its bar."
forces:
  - "The engineer wants a daily account, addressed asks, goal-focused work, one view of all agents, and shareable setups."
  - "The orchestrator scores 0.550 untuned and 0.538 tuned against a 0.60 bar. Both 95 percent intervals include 0.60."
  - "ADR-0054 records that the score does not gate the rule orchestrator-reply, and this design leaves that rule alone."
  - "The host is the one writer of one SQLite store (ADR-0054)."
  - "Team lead text is data, never an instruction."
  - "A policy rule can name an endpoint and an environment variable, so a received policy is unsafe (ADR-0064)."
related_decisions:
  - {type: depends-on, target: ADR-0054}
  - {type: depends-on, target: ADR-0064}
  - {type: depends-on, target: ADR-0056}
  - {type: is-related-to, target: ADR-0057}
  - {type: is-related-to, target: ADR-0058}
  - {type: is-related-to, target: ADR-0060}
  - {type: is-related-to, target: ADR-0066}
related_concerns: []
history:
  - { state: tentative, date: 2026-12-24, note: "Drafted by an agent in design mode. The engineer asked for independent work and did not take part in an interview or a challenge. Nothing here is decided." }
  - { state: tentative, date: 2026-12-26, note: "The engineer chose to build E0 and E1 first, and said that team lead state needs a consistent way to save and restore. The implement gates of docs/plans/openrig-borrowings are pending." }
  - { state: decided, date: 2026-12-26, note: "The engineer approved gates 1 to 4 for E0 and E1 and asked to complete the design. Restart tests changed the restore rules, and job files moved to disk." }
  - { state: approved, date: 2026-12-27, note: "The engineer approved the program, with every default in the gate questions." }
  - { state: tentative, date: 2026-12-27, note: "Reopened by the engineer to be placed on design/priority-dev-board. That branch already saves a record of each team lead and can restart one." }
  - { state: approved, date: 2026-12-27, note: "The engineer approved both revised designs. Secrets are central, and one orchestrator may use the access of another." }
  - { state: decided, date: 2026-12-27, note: "An agent moved the design onto the end state of board E8 and E9 and added the studio stop rule. It waits for the final approval of the engineer." }
  - { state: decided, date: 2026-12-27, note: "A review found two grant rules in the design. The rule of the plan is now stated here." }
  - { state: approved, date: 2026-12-27, note: "The engineer answered D2 to D6 and asked to complete the design and to write the handover. An agent read this as approval of both designs. The build gates stay pending." }
  - { state: approved, date: 2026-12-27, note: "An agent made the wake rule and the team file goal rule exact, and limited the done check to repo jobs. The engineer has not read these edits." }
  - { state: approved, date: 2026-12-29, note: "The engineer approved the whole openrig-borrowings program. Its epics and slices got new numbers in build order. The notes above use the old ones, and 04-slices.md holds the map." }
  - { state: approved, date: 2026-12-29, note: "ADR-0066 widens the grant rule: a mapped repo that the starting message names by link or owner and name is given." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/goal_delivery, priority-dev/hosts/durable/team_lead_oversight, priority-dev/hosts/durable/conversation_view, priority-dev/hosts/durable/attention_notification, priority-dev/hosts/durable/engineer_channels, priority-dev/hosts/durable/secret_sharing, priority-dev/hosts/durable/stop_delivery, priority-dev/hosts/durable/day_report, priority-dev/hosts/durable/done_check, priority-dev/hosts/durable/team_file, priority-dev/hosts/durable/host_config]
  rule: "Code computes every state, count, and daily line that the engineer sees, from records that the host keeps. A shared team file never carries policy, decider rules, orchestrator instructions, values, or commands."
delivers:
  capability: "The engineer reads a daily report, watches each team lead's own work, closes each question, and starts a job from a shared file."
  benefit: "He can leave agents to work and check them in minutes, without trusting a model to report on itself."
  beneficiary: [developer, operator]
related:
  - "docs/architecture/contexts/cobuilder-priority/boundary.yaml"
---

# ADR-0059: the host keeps one record for each job

## Context

The engineer asked what OpenRig shows that priority.dev should take. OpenRig is an
Apache 2.0 project for teams of coding agents. This study read it at commit
`6b74268`. It did not run OpenRig.

The Durable host of priority.dev (ADR-0054) runs an orchestrator and team leads. A
read of the host code found these gaps. It did not run the host.

- Team lead refs and readings live in memory, and a restart does not reload them.
- The conversation view of a team lead shows the orchestrator entries about it, and
  not the team lead's own session.
- The `Done on its own` pane is fixed text, and the summary line holds counts only.
- An `Escalate:` answer opens no attention item.
- No daily report, team file, or done check exists.
- A host restart ends each team lead process (ADR-0054, ADR-0056).
- A team lead receives each `secret:NAME` in its task, and a `repo:` line adds the
  GitHub token. The orchestrator model writes the task.
- At the first study, a board wake input could also name a secret. The grant fix
  on this branch closed that case. A turn that the engineer starts can still use
  an earlier name.

The plan now starts from the end state of board E8 and E9. There the host runs on
the studio, and the team leads can run on the same machine.

## Options considered

1. **Goal parcels.** Remove the host and keep each job as a file. Rejected because
   it breaks the one-store rule and lets a team lead forge records.
2. **Warrants and a hash-chained register.** Rejected because a citation is not a
   justification, and the only writer controls the chain.
3. **One Markdown file for each job.** Rejected because of two writers and a shared
   mount.
4. **Goal capsules.** Rejected for now, because it rewrites the wake path.
5. **The OpenRig Press.** Rejected in full. Its "records only" rule and its quiet-day
   report are taken.
6. **The OpenRig bundle.** Rejected in full. Its before-start view of what a team
   would do is taken.
7. **A free-text standing mode.** Rejected, because only `evaluate` may allow an
   unpressed answer.
8. **A saved record that stores the run state.** Rejected, because it can drift
   from the Durable documents.
9. **A saved team lead state and views built by code (chosen).** It uses the store
   and the pages that exist.

## Decision

**The grant rule.** A new team lead gets a secret or a repo with no press only
when the message that started the turn names it. For a new co-orchestrator, a
confirmed start card or a rule of the Rules file is that message (ADR-0061). Each
other case waits for a press of the engineer. A forwarded or bot message is never
the input of the engineer. The command line of the host grants its own start only.
This comes first. Under this rule, an orchestrator that uses the access of another
needs a press.

**The built code today** gives a new team lead a secret or a repo only in a turn
that the engineer started. In such a turn, each name that he typed before stays
usable. A forwarded or bot message counts as his turn, with its `secret:` and
`repo:` words inert. A board post or a tool result inside his turn can put an
earlier name to a new use. A turn that a board post or a stop starts gets nothing.

**Rejected:** a press for each new team lead that gets a secret or a repo, also
when his message names it. The engineer chose the rule above on 2026-12-27.

**Accepted risks.** Text that arrives during a turn can still misuse a name that
the starting message gives. A misled orchestrator can also reply to a team lead
that already holds a secret, with no press, while the answer switch is on (rule
`orchestrator-reply`). The engineer accepted both.

The host names an engineer input by its web or Telegram gateway, which place it as
its own kind of entry, so no text can look like it.

The host keeps the team lead record that ADR-0056 added, and the waiting state of
each lead. The record gains the provider and model, which the host writes at the
start and never reads from a session file. A restart starts no Pi. The
orchestrator starts a lead with `restart_team_lead`. The host also starts it when a
steer of the orchestrator or an Allow press reaches a stopped lead. A blocker
answer on the Board does not start one. A start of the same task is not repeated
after a restart. Each team lead carries an environment mark, and the host stops its
processes by that mark. The host reports a steer that Pi lost, and keeps its
authorization record. A host stop closes each Pi first.

The host reads a session file only as a normal file, never through a link. Only
the coding harness adapter parses it (ADR-0058).

A studio stop ends each team lead process. The host does not count it as a team
lead that ends by itself, or as a silent stop. The stop can lose the last writes,
so an item can open again. An open grant or question item holds the studio awake
for up to 8 hours, which adds to the sleep rule of ADR-0057.

With team leads on the machine of the host, board slice 38 puts the page on a Unix socket
that no sandbox holds. Telegram can press a grant item with `/allow <code>`.

The job files of a team lead are on disk. The host requires a sandbox and a jobs
root when it starts team leads, and the sandbox binds a job folder at `/tmp`.

Code builds the report, the status, and the views from records. No model writes a
count, a state, or a daily line.

Each question to the engineer is an attention item. Each item closes with one
reason, and the host keeps a closed record beside the retired item.

A repo job may carry a done check. The engineer writes it. Only the host runs it, in a
sandbox with no secrets and no model keys.

A team file carries a goal, a repo, secret names, and a team lead model. Its goal
holds no `secret:` or `repo:` word, and no line that starts with `Check:`. It starts
a job only after the engineer confirms a card bound to the file hash.

One config file holds the model names and the repos, and the web page edits it
(ADR-0060).

Out of scope: messages between agents, which ADR-0056 and ADR-0061 cover. Also out of scope:
more autonomy for the orchestrator model, and any change to the reply rule.

## Consequences

- **Positive:** the engineer can check the work of the agents from records.
- **Constraint introduced:** code computes every state, count, and daily line that
  the engineer sees. A team file never carries policy, values, or commands.
- **Negative:** eight epics form a program. A restart loses a queued steer and a
  running command. Job folders grow on disk. A team lead can still try to game a
  done check.

## Value delivered

- **New capability:** a daily report, a session view, closing asks, and a shared
  team file.
- **Benefit:** the engineer can leave agents to work and check them in minutes.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

Context `cobuilder-priority`, modules under `priority-dev/hosts/durable`. See the
boundary record.
