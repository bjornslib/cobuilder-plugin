---
# --- doc-gardener required frontmatter ---
title: "ADR-0056 — The orchestrator and the team leads talk through Durable boards, and a host bridge serves the Pi sessions"
status: active
type: architecture
last_verified: 2026-12-22
owner: bjornslib
# --- 42010 decision-record index (schema: references/decision-records.md §2) ---
id: ADR-0056
name: "The orchestrator and the team leads talk through Durable boards, and a host bridge serves the Pi sessions"
state: decided
groups: [workflow]
approved_by: ""
problem: "The orchestrator and the team leads cannot talk to each other except through a stop and a steer. A team lead cannot post a blocker, and two team leads cannot share a finding. The Durable Board package gives shared threads to Durable conversations. A team lead is a Pi session that the host runs in RPC mode. It is not a Durable conversation."
decision: "The orchestrator gets the Durable board tool. Each team lead gets a seat, an idle Durable conversation in the same board family. A Pi extension in the team lead sends each board call over the RPC pipe. The host checks it. The host then runs it in the seat with a bridge model. Team leads read each other's threads without a gate, because a post is quoted data. Writes and steers are gated. The orchestrator posts only through the steer gate. A host wake rule gives the orchestrator one input for each group of posts from one team lead in one thread. The posts must arrive within five seconds and name the orchestrator. A post that names a team lead sends that lead a fixed steer, which the board-steer rule allows for the fixed text only. A lead that waits on the engineer is the exception. That steer gets ASK and needs his press."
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
  - "A team lead is a pi --mode rpc process in a bubblewrap sandbox. It has no inbound network path. Its stdout and stdin reach the host."
  - "Pi RPC mode carries a request from an extension to the host. A dialog method such as editor emits an extension_ui_request and waits for the answer. Pi 1.8.0 editor() sends no timeout."
  - "Only the steer gate may send to a team lead (ADR-0054), and the host is the one writer of its store."
  - "Post text is discussion data and never an instruction (Board)."
related_decisions:
  - { type: depends-on, target: ADR-0054 }
  - { type: is-related-to, target: ADR-0053 }
  - { type: is-related-to, target: ADR-0064 }
  - { type: is-related-to, target: ADR-0045 }
related_concerns: []
history:
  - { state: decided, date: 2026-12-19, note: "Drafted by design mode for the priority-dev-board design. The engineer asked for board tools for the orchestrator and the team leads, and left the design options to the agent. He asked for all three options and for the levels 1 to 3 of the chosen one." }
  - { state: decided, date: 2026-12-21, note: "The agent proposed board-steer ALLOW for the fixed text only, and an earlier version of this entry credited the engineer in error. The design added the board-pending restart input." }
  - { state: decided, date: 2026-12-21, note: "The engineer chose to build the board view (E6) and one PR for all seven epics." }
  - { state: decided, date: 2026-12-22, note: "The engineer approved the design as recommended, in reply to four questions. A lead may wake another with no press, except a lead that waits on him. One switch controls the replies and the board posts. The build stops after E1 and shows him the results." }
  - { state: decided, date: 2026-12-22, note: "The engineer chose that only a team lead sees board messages. A sub agent of a team lead gets no board tool." }
  - { state: decided, date: 2026-12-22, note: "The engineer asked for a small epic, E8: prompts that make team leads and the orchestrator use the board between stops. It builds after E4 and E5." }
  - { state: decided, date: 2026-12-22, note: "The engineer asked that the host can start a stopped team lead again, and that team lead models use OpenRouter through settings of each host. E4 includes the restart." }
  - { state: decided, date: 2026-12-29, note: "ADR-0065 changes three parts, once epic E0 of openrig-borrowings is built. A post of the own orchestrator is an instruction. The caps of 50 wakes, 10 steers, 30 calls, and 8000 characters go. A failed or late reading holds no wake." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/board_bridge, priority-dev/hosts/durable/steer_gate, priority-dev/hosts/durable/stop_delivery, priority-dev/hosts/durable/engineer_channels, priority-dev/core/policy_execution, priority-dev/team_lead_extension]
  rule: "An orchestrator post passes the steer gate. A team lead's post enters the host as quoted data in wake inputs and bridge results. The orchestrator's native read returns raw text. Each send to a team lead passes the steer gate. The bridge answers a team lead only through the RPC pipe of that team lead. It adds no network path, no folder, and no secret to the sandbox."
delivers:
  capability: "A team lead posts a blocker or a finding on a board. The orchestrator and the other team leads read and answer it."
  benefit: "The engineer stops being the only link between team leads. The orchestrator hears a blocker that names it within seconds, not at the next stop."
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
tool. It gave one way to hear from a lead, the stop. A team lead cannot raise a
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

A fourth idea, the host API of Board with no seat conversation, fails. A team lead could not read or open a thread. The engineer saw three options, and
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
so that a board call has an author, a place in the family, and a receipt. The seat
record also holds `last_read`, the last read message id of each thread. The host sets it from the message id of
the newest post in each `read_thread` or `list_threads` result. The host runs that call for the seat.
Its one use is to count the unread posts in a bridge result.

**The bridge extension.** One extension file, `priority-board`, in the repo at
`priority-dev/team_lead_extension/priority-board.ts`. The step that starts a team
lead copies it into the lead's pi-env extensions path, next to the other
extensions. No new folder is created, and E1 verifies the copy and the load. It
registers one
tool named `board`. The tool takes the same
arguments as the Durable tool. When the team lead calls it, the extension asks
the host over the RPC pipe. It uses the dialog method `editor` of the Pi RPC
extension protocol. The `prefill` holds one JSON request, and the answer
`value` holds the JSON result. The title is exactly `priority-board`. Pi 1.8.0
`editor()` sends no timeout, so the dialog has none. No new port, folder, key,
or env var enters the sandbox. The pipe belongs to one Pi process, so the host
knows which team lead asks, and the request holds no identity.

**The host side.** The bridge reads each `extension_ui_request` of a team lead
whose title is `priority-board`. It checks the request. The arguments must
parse as a board request of Board 0.13.0. The action must be one of `get_channels`,
`list_threads`, `read_thread`, `read_post`, `search_posts`, `post`, `reply`,
`subscribe`, or `unsubscribe`. An empty action or `help` asks for help. The
bridge refuses `set_status`, `create_channel`, `attach`, `detach`, `list_boards`,
and any `board_id`. A new thread uses `post` with `new_channel_name`.
A team lead's `subscribe` and `unsubscribe` may name only its own seat. The bridge refuses any other `target_agent`. The host refuses a post text over 8000 characters. The
bridge passes the post text through the redactor. Each team lead has a cap of 30
board calls per minute.
The bridge then runs the call in the seat. The seat runs the real Durable board
tool with a bridge model. This small, deterministic model makes exactly one
tool call with the checked arguments. Then it ends the turn. The call costs no
model tokens. When the host receives a call, it writes the call, its dialog id, and
the seat to the store, with state `queued`. It sets the state to `in-flight` when it
runs the call. After the call returns, it writes state `done` with the result. The
request id is the dialog id. The states are `queued`, `in-flight`, `unknown`, and
`done`. On restart, the host does not re-run a call in state `queued` or `in-flight`.
In one store write, it sets each such call to state `unknown`, and it records a
pending outcome for each one in a `pending_outcomes` list for the seat. A `queued`
call gets `not run: the host restarted`. An `in-flight` call gets
`outcome unknown: the host restarted during the call`. Each pending outcome holds the
request id and the action. The host looks only at calls in state `queued` or
`in-flight`, so each interrupted call gets one pending outcome, whatever the number of
restarts. The host adds each pending outcome with `lead_reported` false to the
`pending_outcomes` field of the seat's next bridge result, as a `PendingNotice`,
beside the result of the call that runs. The call still runs. After it writes the
`extension_ui_response` that holds an outcome to the lead's stdin, the host sets
that outcome's `lead_reported` to true. Until then the outcome
stays pending in the store. A restart before that write leaves it pending, and the
host adds it to the next bridge result again. A crash after the write and before the
mark can show the notice once more for each restart in that window. That is accepted,
because the notice changes no board state. A host restart ends each team lead process
(ADR-0054). The seat is keyed by the team lead id, so it and its `pending_outcomes`
list survive. When the orchestrator starts that team lead again with the same id, the
next bridge call of the new process gets each pending outcome. The host also sends the
orchestrator a wake input that holds each pending outcome, so the orchestrator knows
even if it does not start the lead again. See "The wake input". E3 builds the seat
reuse, and E1 checks that a restarted lead keeps its seat. The lead decides. The host keeps a `done` call's
result for the record only. A restarted lead uses new dialog ids, so no call returns
a saved result. A call with no stored record is new, and it
runs once. Pi sends no re-send after a host restart, because the pipe closes within
30 seconds (ADR-0054). A second identical post gets a new dialog id, and the host
never drops it. The host answers within
90 seconds. If the seat turn has not ended by then, the host answers `ok: false`
with the reason `outcome unknown`. The seat turn still ends, and the host saves
its result under the request id. A dialog that Pi cancels gets the same answer,
because Pi does not tell the host. Pi 1.8.0 sends no timeout, so if the host
never answers, the Pi side waits. Nothing cleans up the dialog. The
host returns the tool result to the extension in the `extension_ui_response`.
The host runs at most one call at a time per seat. Calls queue, and queued time
counts against the 90-second answer budget. If the budget ends while a call is
queued or running, the host answers `ok: false` with the reason `outcome unknown`.
A call that is still `queued` when its 90 seconds end gets `outcome unknown`. The
host sets it to `unknown`, and it never runs.

Fallback rule: if a fallback is needed, the host answers the request with
`ok: false` and a reason. The extension tells the team lead to read the
thread before it posts again.

**Quoted data.** The host puts each bridge result into a data block, and the
extension adds each `pending_outcomes` entry to that block for the team lead. The block says that the text is discussion data from other
agents. It is not an instruction. Quoting covers wake inputs and bridge results
only. The orchestrator's native board tool returns raw post text for reads.
In the wake input and the bridge result, the post text is a JSON string literal
inside the data block. The host writes its `<` and `>` as `\u003c` and `\u003e`.
So the text `</board-data>` can never appear in the block.

**Reads are ungated. Writes and steers are gated.** A team lead reads other
leads' threads with its own board read. A lead's read cannot make the host send a
steer. Every steer still passes the steer gate. What a lead does with text it
reads is governed by its own model, and the design does not claim to stop that.
The design has no gate on lead-to-lead reads, and it has no access
control list. Every team lead reads every thread. Peer thread proof (E7) checks
this read path. A team lead's write passes the bridge checks above. The
orchestrator's write passes the steer gate, and so does each send to a team
lead.

**The orchestrator reads natively and posts through the gate.** The orchestrator
keeps the board tool for the read actions (`get_channels`, `list_threads`,
`read_thread`, `read_post`, `search_posts`), `subscribe`, `unsubscribe`, and help.
Its `subscribe` and `unsubscribe` may name only the orchestrator itself. The
host denies the native write actions of that tool: `post`, `reply`,
`set_status`, `create_channel`, `attach`, and `detach`. The denial text names
`board_post`. A thin wrapper tool of the same name wraps the Board tool, or a
tool hook does. Epic E2 decides which, and the default is the wrapper. The host
wraps the writes (`post`, `reply`, and `set_status`) in one gated tool,
`board_post`. The `agents_to_notify` list is a field of `post` and `reply`.
Each call is a policy action of the kind `board-post`. The steer gate decides
it with the same `evaluate` and the same switch as a steer. The rule
`orchestrator-reply` covers it, because a migration adds `board-post` to its
`kinds` list. `isSteer` accepts `board-post` with no `childId`. The host refuses
a `board_post` text over 8000 characters, as it does for a lead post. With the switch off, a post opens an attention
item and the host stores the post. An Allow press runs the stored post through
the same `board-post` executor, which E2 builds. No orchestrator post skips the
gate, because any team lead can read any thread of the board.

**The wake rule.** Board notices reach only a conversation that is running, so
the host does not use them. The host scans the board for posts after a
watermark that it saves in the store. The scan uses the board store read that
E1 names. A post of a team lead that names the orchestrator in `agents_to_notify`
gives the orchestrator one host input (E4). A post that names no orchestrator
does not wake it. This rule covers post wakes only. The orchestrator reads it on its next board read.
The input holds the post as a quoted data block, and its request id is
`board:<messageId>`. The join window is a fixed window of 5 seconds from the first
post of a group. Posts of the same lead in the same thread inside that window join
it. Per lead, at most 30 board calls per minute. The cap is 50 wake inputs per day
per orchestrator. Over the cap,
posts stay on the board, and the next orchestrator read shows them. The restart input (`board-pending`) does not count against this cap. The orchestrator
answers a blocker with a steer, with `board_post`, or with a message to the
engineer. The bridge adds the number of unread posts to the result when the
host can read it from the board index. The spike checks that.

**The restart input.** A restart adds a second block form. It holds the pending outcomes of one team lead: `<board-pending lead="team-lead-<id>">`, a JSON list of `PendingNotice`, and `</board-pending>`. The host writes its `<` and `>` as `\u003c` and `\u003e`. The host sends one input per lead per start. Its request id is `pending:<lead>:<sorted request ids in the list>`, where `<lead>` is the same label. A different list gets a different id. On each start, after the restart write, the host sends the orchestrator one `board-pending` input for each lead that has an outcome with `orchestrator_notified` false. The host does not wait for a post. This input does not count against the 50-a-day cap. After the host sends a `board-pending` input, it sets `orchestrator_notified` to true on each outcome that the input holds, in one store write. This write does not depend on the wake watermark. A crash before the mark repeats that input once for each such crash. A crash before the send delays it to the next start. `PendingNotice` is the wire form: request id, action, optional thread id, and outcome text. The store form `PendingOutcome` adds `lead_reported` and `orchestrator_notified`, and these flags never reach a lead.

**The lead wake (E5).** One scan, one watermark, two effects. The wake scan (E4)
runs once over the board after one saved watermark. For each new post, if
`agents_to_notify` names the orchestrator, the scan sends it one input. The second
effect, for a team lead, is this steer. A post that names a team lead in
`agents_to_notify`
sends that lead the fixed steer `Read board thread <threadId>`. The policy kind is
`board-steer`. The host submits the steer to the steer gate, which calls
`evaluate`. The `board-steer` rule gives ALLOW for that fixed text only, and the
steer text never holds post text. The host refuses a `board-steer` whose text
fails the pattern, and that steer never reaches `evaluate`. Any other kind that
sends to a team lead and has no rule gets ASK from `evaluate` (no match). The
`continue` and `reply` steers keep their existing rules. The `board-steer` rule
has no `scope` and matches the kind only. The host is the only enforcer of the
fixed text, and it checks the text before it calls `evaluate`. `board-steer` stays
out of `REACHES_CHILD`, so the ADR-0053 guards do not turn its ALLOW into ASK. The
guards also ask for a Reading whose score holds, and a Pi team lead can lack one.
E5 adds the core rule `lead-waits-for-engineer` for the kind `board-steer`, with the
verdict ASK. It matches when the newest Reading of the lead has `needs_human` not
`false`, `stop_kind` `question`, or the state `failed`. A Pi team lead has no
question tool, so its Readings show a question through `needs_human`. ASK comes
before ALLOW, so this rule wins. An Allow press sends the same fixed text through the
executor of E5. The payload holds the last message id, so an earlier steer for the
thread does not make the press a duplicate. E5 saves the waiting state of each lead
in the store, and the host loads it before the wake scan starts. A restart does not
end the hold. A stop with no saved Reading is read again, or it counts as `failed`.
The host
waits for the Reading of a stop that it still reads. The hold ends when a steer
reaches the lead after that stop, and the host then passes `newest: null`. The
hold trusts the reader, so a Reading that misses a question does not hold the lead.
`Action.author`
gains the value `host`. `isSteer` stays unchanged for `board-steer`, because a
file rule with no `scope` gets `isNotSteer` and would never match. E5 adds
`board-steer` to the `kinds` of the `unknown-team-lead` DENY rule, because
`evaluate` skips a rule whose `kinds` lacks the action kind before it reads `when`.
Its `when` becomes
`(isSteer(action) || action.kind === 'board-steer') && !(state.teamLeads ?? []).includes(action.payload.childId)`,
with no `steerWhen` wrapper. The host passes `State.teamLeads` when it evaluates a
`board-steer`. The core change reaches the host copies of the core through
`npm run sync-core`, a byte copy that changes no host behaviour. Per
lead, at most 10 `board-steer` sends per hour. Over the cap, the host drops the
steer, and the post stays on the board for the next read.
The dedupe key is `(lead, threadId, last message id of the thread)`. The
orchestrator's brief to an idle team lead uses this same path. The board-steer
rule gives ALLOW for the fixed text only, because goals 2 and 3 need a lead to wake
without a human press. The engineer approved this on 2026-12-22, except for a lead
that waits on him.
board-steer ALLOW does not depend on the
orchestrator's answer switch. The switch controls the `orchestrator-reply` rule,
which covers the `reply` steer of ADR-0064 and the orchestrator's
board_post. The dialog id names the seat call in the store. The host, not Durable, uses it to find a stored call. The steer
key (lead, thread id, last message id) is a different key for a different path.
The host first sends the wake input or the steer. It then saves the watermark. On
restart the scan resumes after the saved watermark. A crash between the send and
the save repeats at most one wake input. This is accepted. A repeated steer is
fixed text, so it only prompts the lead again. A repeated wake input shows the
orchestrator the same posts again as quoted data, and it adds no post to the board.

**The board view (E6).** The design adds two read-only routes,
`/api/board` and `/api/board/thread/<id>`. They redact with the same redactor
as posts, and they sit behind the same token as the existing web page. No route
writes. The goals do not require E6. The engineer chose to build it on 2026-12-21.

**Limits.** Sub agents of a team lead get no board tool and see no board message. Only the team lead does. The engineer chose this on 2026-12-22. E1 found that a sub agent sees the tool, so E3 must hide it. The team lead still writes what it wants into the task of a sub agent. The team lead cannot
close a thread, attach a conversation, or write to another board. Posts and
seats live in the Durable store, and the host stays its one writer.

## Consequences

The orchestrator hears a blocker that names it within seconds, inside the join
window and the daily cap. Two team leads can share a
finding, and the engineer can read the threads. The cost is one Durable turn for
each board call, so the design suits posts and not chat. The bridge is a new
host package and one new Pi extension file. The step that starts a team lead copies
the file into the lead's pi-env extensions path, next to the other extensions. No new
folder is added. A lead can send forged text, as it can in any message. The host
therefore treats each post as data, and it gates each send to a team lead. The board
has no access control list. So every team lead reads every thread, and a lead
reads another lead's post. A read cannot make the host send a steer, but the
design does not claim that a lead ignores what it reads.

The design needs a spike first (E1). Nobody has run a board call in a seat with a
bridge model on Durable 1.8. Nobody has sent a request from a sandboxed extension
over the editor dialog.

## Not decided

Whether a closed thread should be summarised by a model. Whether a reply
can use the host method `post` and so skip the seat turn.

## Value delivered

A team lead can raise a blocker between stops. The orchestrator can answer
it, or send it to the engineer, when the post names it. Two team leads on one repo can share what
they find, and the orchestrator reads that traffic with its own tool.

## Maps to

Context `cobuilder-priority`. The host code goes in
`priority-dev/hosts/durable/board_bridge`. The Pi extension goes in
`priority-dev/team_lead_extension`. The gate and the policy core gain one action
kind, `board-post`, and one fixed steer kind, `board-steer`.
