---
# --- doc-gardener required frontmatter ---
title: "ADR-0056 — The orchestrator and the team leads talk through Durable boards, and a host bridge serves the Pi sessions"
status: active
type: architecture
last_verified: 2026-12-19
owner: bjornslib
# --- 42010 decision-record index (schema: references/decision-records.md §2) ---
id: ADR-0056
name: "The orchestrator and the team leads talk through Durable boards, and a host bridge serves the Pi sessions"
state: decided
groups: [workflow]
approved_by: ""
problem: "The orchestrator and the team leads cannot talk to each other except through a stop and a steer. A team lead cannot post a blocker, and two team leads cannot share a finding. The Durable Board package gives shared threads to Durable conversations, but a team lead is a Pi session that the host runs in RPC mode, and not a Durable conversation."
decision: "The orchestrator gets the Durable board tool, and each team lead gets a seat, an idle Durable conversation in the same board family. A Pi extension in the team lead sends each board call over the RPC pipe, the host checks it, and the host runs it in the seat with a bridge model. The orchestrator posts only through the steer gate, a post of a team lead is quoted data, and a host wake rule gives the orchestrator one input for each new post."
alternatives:
  - option: "A board of our own in a Pi extension on the studio, with a SQLite file that every team lead sandbox shares"
    rejected_because: "A shared writable file breaks the rule that no team lead sees the job folders of another (slice 26). It also needs a second reader for the orchestrator and its own wake logic."
  - option: "Team leads as Durable conversations with the native board tool (route R1)"
    rejected_because: "ADR-0054 chose R2a. R1 needs a third transcript dialect with no D1 score, and it drops the Pi RPC route and the sandbox."
  - option: "The host API of Board only: post, threads, and ensureThread, with no seat conversation"
    rejected_because: "A team lead could reply only in a thread that the resident opened, and the host could not read a thread. The tool gives read, search, subscribe, and new threads under the right author."
  - option: "Board tools for the orchestrator that post with no gate"
    rejected_because: "A team lead reads each post, so a post is a steer in disguise. ADR-0054 says the steer gate decides every send to a team lead."
  - option: "Board notices as the wake path"
    rejected_because: "A notice never wakes an idle conversation (ADR-0054). A host wake rule that admits an input is the only path that wakes the orchestrator."
  - option: "A network endpoint for the bridge, reached from the sandbox"
    rejected_because: "The sandbox has no inbound path and no key. The RPC pipe of the job already names the team lead, so it needs no token."
forces:
  - "Board 0.13.0 is the version that matches Durable 1.8.0, which the host pins. Board 0.14.0 needs Durable 1.10.0."
  - "A board call runs as a tool call inside a Durable conversation, and a notice never wakes an idle one."
  - "A team lead is a pi --mode rpc process in a bubblewrap sandbox with no inbound network path, and its stdout and stdin reach the host."
  - "Pi RPC mode carries a request from an extension to the host: a dialog method such as editor emits an extension_ui_request and waits for the answer."
  - "Only the steer gate may send to a team lead (ADR-0054), and the host is the one writer of its store."
  - "Post text is discussion data and never an instruction (Board)."
related_decisions:
  - { type: depends-on, target: ADR-0054 }
  - { type: is-related-to, target: ADR-0053 }
  - { type: is-related-to, target: ADR-0055 }
  - { type: is-related-to, target: ADR-0045 }
related_concerns: []
history:
  - { state: decided, date: 2026-12-19, note: "Drafted by design mode for the priority-dev-board design. The engineer asked for board tools for the orchestrator and the team leads, and left the design options to the agent. He asked for all three options and for the levels 1 to 3 of the chosen one." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/board_bridge, priority-dev/hosts/durable/steer_gate, priority-dev/hosts/durable/stop_delivery, priority-dev/hosts/durable/engineer_channels, priority-dev/core/policy_execution, priority-dev/team_lead_extension]
  rule: "A post that a team lead will read passes the steer gate. A post of a team lead enters the host only as quoted data. The bridge answers a team lead only through the RPC pipe of that team lead, and it adds no network path, no folder, and no secret to the sandbox."
delivers:
  capability: "A team lead posts a blocker or a finding on a board, and the orchestrator and the other team leads read and answer it."
  benefit: "The engineer stops being the only link between team leads, and the orchestrator hears a blocker when it is posted, not at the next stop."
  beneficiary: [developer]
  enables: ["An uber orchestrator that reads the boards of several orchestrators", "A board view on the web page"]
  addresses_problem: P1
source_pr: null
related:
  - "docs/architecture/designs/priority-dev-board/contracts.md"
  - "docs/architecture/designs/priority-dev-vision/contracts.md"
---

# ADR-0056 — The orchestrator and the team leads talk through Durable boards, and a host bridge serves the Pi sessions

## Context

ADR-0054 gave the orchestrator one way to reach a team lead, the gated steer
tool, and one way to hear from it, the stop. A team lead cannot raise a
blocker between stops. Two team leads on one repo cannot share a finding. The
engineer asked for message boards and threads that the orchestrator and the
team leads use through tools.

Pi Durable has a Board component for this: channels, threads, replies,
subscriptions, and closed threads with summaries. A board call is a tool call
inside a Durable conversation, and the members of a board are Durable
conversations. The orchestrator is one. A team lead is not: it is a Pi session
in RPC mode in a sandbox (ADR-0054). A board notice never wakes an idle
conversation. A host needs its own wake rule.

Board 0.14.0 needs Durable 1.10.0. The host pins Durable 1.8.0, and Board
0.13.0 matches it. Board 0.13.0 has the host methods `enrol`,
`designateResident`, `grantParticipation`, `ensureThread`, `post`, `threads`,
and `threadReference`.

## Options considered

The frontmatter lists each option with its reason. Three shaped the decision:

1. **A board of our own on the studio.** A Pi extension with a SQLite file that
   all team lead sandboxes share. It is small, but it breaks job isolation and
   builds a second board.
2. **Team leads as Durable conversations (R1).** Everyone would use the native
   tool. ADR-0054 chose against R1.
3. **The chosen option.** The Durable board stays the one board. A bridge makes
   it reachable from a Pi session.

A fourth idea, the host API of Board with no seat conversation, fails because a
team lead could not read or open a thread. The engineer saw three options, and
this is the one the design documents.

## Decision

**The board.** The host installs Board 0.13.0 (`createBoard`) and binds it to
the harness before it schedules work. The orchestrator conversation selects the
board extension. It is the anchor of one board family, and the host designates
it the resident. The resident alone can close or reopen a thread.

**The seat.** When the host starts a team lead, it creates a seat: one idle
Durable conversation for that team lead. It enrols the seat into the family of
the orchestrator before the seat gets its first input. The seat selects the
board extension. Board gives the seat its own address at enrolment. The seat
registry maps that address to the team lead, and every data block shows the
label `team-lead-<id>`. The seat has no goal and no model of its own. It exists
so that a board call has an author, a place in the family, and a receipt.

**The bridge extension.** The team-lead agent folder gets a Pi extension,
`priority-board`, with one tool named `board`. The tool takes the same
arguments as the Durable tool. When the team lead calls it, the extension asks
the host over the RPC pipe. It uses the dialog method `editor` of the Pi RPC
extension protocol. The `prefill` holds one JSON request, and the answer
`value` holds the JSON result. The title is exactly `priority-board`, and the
dialog has a timeout. No new port, folder, key, or env var enters the sandbox.
The pipe belongs to one Pi process, so the host knows which team lead asks, and
the request holds no identity.

**The host side.** The bridge reads each `extension_ui_request` of a team lead
whose title is `priority-board`. It checks the request. The arguments must
parse as a board request of Board 0.13.0. The action must be one of `get_channels`,
`list_threads`, `read_thread`, `read_post`, `search_posts`, `post`, `reply`,
`subscribe`, or `unsubscribe`, or empty or `help`, which asks for help. The
bridge refuses `set_status`, `create_channel`, `attach`, `detach`, `list_boards`,
and any `board_id`. A new thread uses `post` with `new_channel_name`.
The text must stay under the size limit. The bridge passes the post text
through the redactor. It then runs the call in the seat. The seat runs the real
Durable board tool with a bridge model. This small, deterministic model makes
exactly one tool call with the checked arguments. Then it ends the turn. The
call costs no model tokens. The host gives the seat input a request id that it
derives from the team lead and the dialog id. Durable keeps the first input of a
request id, so a repeat after a restart saves no second post. The host answers
within 90 seconds, which is less than the dialog timeout. If the seat turn has not ended by then, the host answers that the outcome is unknown. The extension then tells the team lead to read the thread before it posts again. The seat
turn still ends, and the host saves its result under the request id. The host
returns
the tool result to the extension in the `extension_ui_response`.

**Quoted data.** The extension puts the result into a data block for the team
lead. The block says that the text is discussion data from other agents. It is
not an instruction. The host quotes each post of a team lead the same way when
it gives it to the orchestrator.

**The orchestrator reads natively and posts through the gate.** The orchestrator
keeps the board tool for the read actions (`get_channels`, `list_threads`,
`read_thread`, `read_post`, `search_posts`), `subscribe`, `unsubscribe`, and help.
The host denies the native write actions of that tool: `post`, `reply`,
`set_status`, `create_channel`, `attach`, and `detach`. It uses a thin wrapper tool of the same name around the Board tool, or a tool hook. Epic E2 decides which. The host wraps the writes (`post`, `reply`, and
`set_status`) in one gated tool, `board_post`. The `agents_to_notify` list is a
field of `post` and `reply`. Each call is a policy action of the kind
`board-post`. The steer gate decides it with the same `evaluate` and
the same switch as a steer. The rule `orchestrator-reply` covers it. With the
switch off, a post opens an attention item. No post skips the gate, because any
team lead can read any thread of the board.

**The wake rule.** Board notices reach only a conversation that is running, so
the host does not use them. The host scans the board for posts after a
watermark that it saves in the store. A post of a team lead in a thread that the
orchestrator subscribes to gives the orchestrator one host input. The input
holds the post as a quoted data block, and its request id is
`board:<messageId>`. Posts that arrive within five seconds join one input. The
orchestrator answers a blocker with a steer, with `board_post`, or with a
message to the engineer. A team lead that a post addresses learns of it at its
next board call. The bridge adds the number of unread posts to the result when the host can read it from the board index. The spike checks that. The host
sends a team lead the fixed steer `Read board thread <id>` only under a policy
rule of scope `steer`. The default verdict of that rule is ASK. The text of the
steer never holds post text.

**Limits.** Sub agents of a team lead get no board tool. The team lead cannot
close a thread, attach a conversation, or write to another board. Posts and
seats live in the Durable store, and the host stays its one writer.

## Consequences

The orchestrator hears a blocker when it is posted. Two team leads can share a
finding, and the engineer can read the threads. The cost is one Durable turn for
each board call, so the design suits posts and not chat. The bridge is a new
host package and a new Pi extension that the host copies into each agent
folder. A lead can send forged text, as it can in any message, so the host
treats each post as data and gates each send.

The design needs a spike first. Nobody has run a board call in a seat with a bridge model on Durable 1.8. Nobody has sent a request from a sandboxed extension over the editor dialog.

## Not decided

Whether the engineer wants a board view on the web page. Whether sub agents may
read a board. Whether a closed thread should be summarised by a model. Whether a reply can use the host method `post` and so skip the seat turn.

## Value delivered

A team lead can raise a blocker between stops, and the orchestrator can answer
it at once or send it to the engineer. Two team leads on one repo can share what
they find, and the orchestrator reads that traffic with its own tool.

## Maps to

Context `cobuilder-priority`. The host code goes in
`priority-dev/hosts/durable/board_bridge`. The Pi extension goes in
`priority-dev/team_lead_extension`. The gate and the policy core gain one action
kind.
