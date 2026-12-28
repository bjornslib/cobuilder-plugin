---
# --- doc-gardener required frontmatter ---
title: "ADR-0054 — An orchestrator on one Pi Durable host reads each team-lead stop and steers through a gated tool"
status: active
type: architecture
last_verified: 2026-12-08
owner: bjornslib
# --- 42010 decision-record index (schema: references/decision-records.md §2) ---
id: ADR-0054
name: "An orchestrator on one Pi Durable host reads each team-lead stop and steers through a gated tool"
state: decided
groups: [workflow]
approved_by: ""
problem: "The engineer runs many coding agents and is the only link between them. No agent plans the work, hands it to a team lead, or answers an obvious question. The priority reader gives a Reading at each stop, but nothing acts on it. Every agent runs on the engineer's own machine, so the engineer must watch each one."
decision: "One Pi Durable 1.8 host on one Lightning machine holds the orchestrator, the one agent that the engineer talks to. A team lead is a Pi session that the host runs over pi-env in RPC mode. At each stop, the host sends the Reading and the full last response to the orchestrator. D1 proposes, and the orchestrator decides. It sends only through a steer tool, and a steer gate decides each call. In the spikes the gate runs a fixed rule list, and E5 replaces it with evaluate. The host code is a host adapter in priority-dev/hosts/durable. This amends ADR-0053: until E5, the rule list and not evaluate may allow a steer that no person pressed."
alternatives:
  - option: "Probe R1, R2a, and R2b side by side in E4"
    rejected_because: "R2a needs no ingress and no new dialect. The engineer chose R2a first, and R1 and R2b run only when R2a fails a check."
  - option: "A Durable conversation as the first team-lead route (R1)"
    rejected_because: "R1 needs a third transcript dialect, and D1 has no score on it. score_holds would stay false (ADR-0053)."
  - option: "The separate advisor and actuator of ADR-0053"
    rejected_because: "The engineer wants the orchestrator to decide and to ignore D1 when it judges so. One gated steer tool is the one send path."
  - option: "Build evaluate inside the spikes"
    rejected_because: "The spikes test the host and the routes. A short fixed rule list enforces the policy until E5 builds evaluate."
  - option: "A Postgres store, or several hosts with a link between them"
    rejected_because: "Durable ships no Postgres adapter. The engineer chose one host and its SQLite store, with no link between hosts."
  - option: "pi-durable-bot as the human channel, as it ships"
    rejected_because: "It runs its own host and gives the bot shell control with no approval step. A gateway in the host keeps one writer."
  - option: "disler/durable-pi as the base"
    rejected_because: "It pins Durable 1.0.3, runs one device each, and has no board. Only the shape of its HTTP API carries over."
  - option: "herdr as the agent messaging layer"
    rejected_because: "Its README does not say how messages travel or whether they persist. Durable already stores every input."
  - option: "Board notices as the only report path"
    rejected_because: "A notice never wakes an idle conversation. An Agents report or an admitted input wakes it."
  - option: "Claude Code sessions as workers"
    rejected_because: "The engineer chose Pi workers only for now."
  - option: "A read-only inspection tool inside the host (file reads, grep, and git commands, with no Pi session)"
    rejected_because: "The engineer wants the inspection to run as a fresh Pi session in the folder of the team lead, on its machine, so that it sees the workspace as the team lead sees it. Read-only Pi tools give the same safety."
forces:
  - "Pi Durable 1.8 is experimental. One process writes a store, and no lock works across processes."
  - "Durable has no network endpoint and checks no sender."
  - "A Board notice never wakes an idle conversation. An Agents report and an admitted input do."
  - "pi --mode rpc takes a steer command on stdin and reports agent_settled on stdout."
  - "A dropped pi-env link kills the remote process within 30 seconds."
  - "D1 scored 0.654 on Claude Code stops. No score exists for a Durable dialect."
related_decisions:
  - { type: amends, target: ADR-0053 }
  - { type: is-related-to, target: ADR-0063 }
  - { type: is-related-to, target: ADR-0045 }
  - { type: is-related-to, target: ADR-0040 }
related_concerns: []
history:
  - { state: decided, date: 2026-12-08, note: "Drafted by design mode for the priority-dev-vision design. Epics E8 to E10 of priority-dev-pi-extension moved in as E4 to E6. The engineer chose the orchestrator as the one agent, D1 as a proposer, one gated steer tool, a fixed rule list in the spikes, and R2a first." }
  - { state: decided, date: 2026-12-13, note: "Amended for slice 21. The engineer proposed that the orchestrator inspect the workspace of the team lead before it answers. The orchestrator gets inspect_workspace, a fresh Pi session with read-only tools in the folder of the team lead. It writes nothing, and the steer tool stays the one send path." }
  - { state: decided, date: 2026-12-14, note: "Amended for slice 16, attempt 2. A press of the engineer on an attention item (Allow) sends the steer of that item with no evaluate call. ADR-0053 limits evaluate to an answer that no person pressed. The stale-Reading check and the sent-once check still run. Proposed by the main agent after a live run, where a relayed answer of the engineer was denied. The engineer confirmed it on 2026-12-15 (option a: a press always sends, and only the stale-Reading and sent-once checks stop it)." }
  - { state: decided, date: 2026-12-15, note: "Amended for slices 13 and 22. The engineer chose that the orchestrator answers the team lead on his behalf, with a rule of priority-policy.json to turn it off. The rule orchestrator-reply allows a reply of the orchestrator. needs-human-or-abstain now applies to continue only, and the two ADR-0053 guards do not apply to a steer-scope file rule. The orchestrator also gets start_team_lead, so a goal from the engineer starts the work." }
  - { state: decided, date: 2026-12-15, note: "ADR-0064 extends the steer gate: a policy rule can ask an HTTP decider for ALLOW, ASK, or DENY, and a switch on the web page turns the rule orchestrator-reply on and off. The decision text of this record is unchanged." }
  - { state: decided, date: 2026-12-29, note: "ADR-0065 changes two parts, once epic E9 of openrig-borrowings is built. A stop reaches the orchestrator before its reading, and a steer needs no reading hash. The gate still decides each steer." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/stop_delivery, priority-dev/hosts/durable/steer_delivery, priority-dev/hosts/durable/steer_gate, priority-dev/hosts/durable/attention_notification, priority-dev/hosts/durable/workspace_inspection, priority-dev/hosts/durable/engineer_channels, priority-dev/core/policy_execution]
  rule: "The orchestrator sends to a team lead only through the steer tool, and the steer gate decides each call of the orchestrator before the send. A press of the engineer is the authorization of its own steer. The host is the one writer of its store."
delivers:
  capability: "An orchestrator reads each stop of a team lead first, and answers or notifies the engineer."
  benefit: "The engineer stops being the only link between agents, and sees only what the gate sends to attention."
  beneficiary: [developer]
  enables: ["An uber orchestrator over several orchestrators", "A human channel over Telegram and the web"]
  addresses_problem: P1
source_pr: null
related:
  - "docs/architecture/designs/priority-dev-vision/contracts.md"
  - "docs/architecture/designs/priority-dev-vision/research.md"
---

# ADR-0054 — An orchestrator on one Pi Durable host reads each team-lead stop and steers through a gated tool

## Context

ADR-0053 planned a Pi Durable orchestrator with an advisor, `evaluate`, and
an actuator. Durable 1.8 now gives durable conversations, background
subagents, signals, and remote tools in one host. `priority read` gives a
Reading for a Pi stop. `research.md` holds the facts and their sources.

## Options considered

The frontmatter lists each option with its reason. Three shaped the decision:

1. **A Durable conversation as the team lead (R1).** One host holds all
   agents, but D1 has no score on a Durable dialect.
2. **A free-standing Pi session that posts to the host (R2b).** It survives a
   host restart, but it needs an authenticated ingress and a long poll.
3. **The chosen option.** The host runs the team lead with `pi --mode rpc`
   over pi-env (R2a). The host reads stops on stdout and writes steers to
   stdin.

## Decision

**One host.** One Durable 1.8 host on one Lightning machine holds the
orchestrator and its store. It is the one writer of that store. No link
between hosts exists.

**The one agent.** The engineer talks to the orchestrator. Epic E9 puts an
uber orchestrator in that role, over several orchestrators.

**Reading first.** At each team-lead stop, the host runs `priority read` and
admits a `ChildReading` with the full last response. The orchestrator reads
it first. It calls `session_transcript` only when it needs more.

**Workspace inspection.** Amended on 2026-12-13 for slice 21. When the
Reading and the transcript are not enough, the orchestrator may call
`inspect_workspace` with one question. The tool starts a fresh `pi -p`
session in the folder of the team lead, on the machine of the team lead. The
session has only the `read`, `grep`, `find`, and `ls` tools, and it has no
session file, no extensions, no skills, and no MCP. Its answer comes back
inside a quoted data block. The tool writes nothing, and it does not change
the rule that the orchestrator sends only through `steer_team_lead`.

**The engineer's press.** Amended on 2026-12-14 for slice 16. An ASK or a
DENY opens an attention item, and the web page shows Allow and Deny on it.
Allow is the press of the engineer. The host sends the steer of the item
through `steerTeamLead` with the rule id `engineer-press`, and it does not
call `evaluate`. ADR-0053 lets only `evaluate` allow an answer that no person
pressed, and this answer is pressed. The policy cannot take this role: its
rule `needs-human-or-abstain` does not read the author, so it denies a
pressed reply too. The stale-Reading check and the sent-once check still run.
An item that is not open sends nothing. Deny sends nothing. The orchestrator
cannot press, because a press comes only through `POST /api/item` with the
page token.

**The orchestrator answers for the engineer.** Amended on 2026-12-15 for
slices 13 and 22, by the engineer's choice. The engineer gives the
orchestrator a goal, and the orchestrator steers the team lead to it. The
rule `orchestrator-reply` of `priority-policy.json` allows a reply of the
orchestrator. The engineer turns it off when he sets its verdict to `ASK`.
A file rule with `"scope": "steer"` applies to a steer of the orchestrator.
The ADR-0053 guards (a question stop, and `score_holds`) protect an answer
that D1 proposed, so they do not apply to such a rule.
`needs-human-or-abstain` applies to `continue` only. The rules
`unknown-team-lead`, `stale-reading`, and `steer-too-long` still deny a
reply. The orchestrator answer score does not gate the rule. The tool
`start_team_lead` lets the orchestrator start the team lead for a goal.

**Propose and decide.** D1 proposes steps in each Reading. The orchestrator
may follow, edit, or ignore them. It sends only through `steer_team_lead`,
and the tool records `followsD1`.

**The steer gate.** A `beforeTool` hook decides each steer. In the spikes it
runs a fixed rule list: the first DENY wins, and no match gives ASK. E5
replaces the list with `evaluate`. ASK or DENY opens an attention item.
Just before the send, the tool checks that `readingHash` still names the
newest Reading. This amends the ADR-0053 rule that only `evaluate` may allow
an answer that no person pressed. Until E5, the rule list holds that role.
Its one ALLOW rule passes a D1 `continue` step unchanged, and it does not
check `score_holds`. D1 has no passing Pi score, and the spikes must test the
orchestrator as it steers a team lead with no press. E5 restores the
`score_holds` condition.

**Code home.** The host is a host adapter of the cobuilder-priority context,
in `priority-dev/hosts/durable`. It uses the priority core and calls
`priority read` as a process (ADR-0045). Each folder of the host is a noun phrase for what it gives, such as
`steer_delivery/`, and each file names a glossary term. No folder names a
technical layer.

**Routes.** Probe E4 tests R2a first. R1 and R2b run only when R2a fails a
check.

## Consequences

- The program depends on an experimental host and on pinned components.
- One host is one point of failure. Spike E1 tests a kill and a restart.
- An RPC steer has no request id. The host writes the authorization record
  first and checks the session file before a resend.
- Agent talk stays on the board, and task state stays in the tracker.
