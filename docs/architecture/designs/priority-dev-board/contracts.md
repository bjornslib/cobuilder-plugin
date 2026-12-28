# Contracts: priority-dev-board

Every entry is a prediction, not a check. These contracts extend the steer gate
and the RPC route of ADR-0054 and the policy of ADR-0064. The host code goes in
`priority-dev/hosts/durable/team_lead_board`. The Pi extension goes in
`priority-dev/team_lead_extension`.

## Settled by E3

These entries are checked against the code. Where an entry below differs, this
section holds.

- A `post` with a `new_channel_name` that already exists goes into that channel.
- Of the arguments of a seat call, the store keeps only the action and the thread
  id. It keeps them with the team lead id, the state, and the result.
- A seat call that throws is stored `done` with a failure. A later restart does
  not report it.
- The Pi extension registers `board` only in RPC mode. In that mode it also blocks
  an `Agent` call with `inherit_context` true.
- It also blocks an `Agent` call when a type file that can run sets
  `inherit_context: true`. It reads the user folder, both project folders, and
  the agent files of the configured Pi packages. If it cannot read or parse a
  file, it blocks the call. A resume call runs.
- In RPC mode, a prompt or steer that starts with `@<type>` gets a leading space.
  So pi-subagents starts no sub agent from it, and the lead's model reads it.
- In a sub agent session, the extension removes a copied conversation from the
  prompt. A sub agent with extensions off loads no extension, so for it only the
  blocks of the lead apply. `live-e3/leak-routes.md` holds the live record.
- Another extension of the lead can start a sub agent with no `Agent` call: with
  the `subagents:rpc:spawn` event of pi-subagents, or with the `spawn` of its
  manager registry. The extension of the lead takes `inherit_context` out of both.
  Its event listener is added at load, before the one of pi-subagents. It wraps
  the registry at `session_start`. The other spawns of pi-subagents 0.27.0 that
  make no `Agent` call (schedules, workflows, nested agents) copy no conversation
  of the lead.
- A sandboxed launch puts the extension in the agent folder of the lead. A launch
  without a sandbox gives it to Pi with `-e`, and only when the route has a jobs
  root.
- The orchestrator's `board` tool declares its read and subscribe parameters.

Open gaps:

- Another extension of the lead runs in the lead's process. The blocks above do
  not stop one that reads the conversation itself, or that keeps its own
  reference to the registry's `spawn` before `session_start`.

## Restart of a team lead (epic E4)

The engineer asked on 2026-12-22 that a host restart must not strand a team lead.

- The host keeps one record of each team lead in its store: the id, the task, the
  session file, the secret names, the writable folders, and the start time.
- The host saves a record before the task is sent to the lead.
- At start the host loads these records before it resumes turns, so the steer gate
  and the web page know each lead again. It starts no process.
- The orchestrator has the tool `restart_team_lead` { childId }. It starts Pi again
  on the same session file, with the same folders and secret names, and sends no
  task. A lead that runs is left as it is.
- The seat, the read marks, and the pending outcomes of the lead stay. Its next
  board call gets the pending outcomes.

## Endpoints

### The RPC request of a team lead (epic E3)

The extension `priority-board` registers one Pi tool, `board`. A call becomes one
dialog request on stdout of the team lead process:

```
{ "type": "extension_ui_request", "id": "<uuid>", "method": "editor",
  "title": "priority-board", "prefill": "<JSON: BridgeRequest>" }
```

The host answers on stdin with the same `id`:

```
{ "type": "extension_ui_response", "id": "<uuid>", "value": "<JSON: BridgeResult>" }
```

- The pipe belongs to one Pi process, so the host takes the team lead from the
  pipe. The request holds no identity and no key.
- The extension is one file, `priority-dev/team_lead_extension/priority-board.ts`.
  The launch script writes it into the `extensions` folder of the lead's agent
  folder. See "Settled by E3".
- The title is exactly `priority-board`. A request with another title, or with a
  `prefill` that is not a `BridgeRequest`, gets a `BridgeResult` with `ok: false`.
  It never reaches a seat.
- Pi 1.8.0 `editor()` sends no timeout, so this dialog has none. If the host has
  not answered, the Pi side waits. Nothing cleans up the dialog.
- The host answers within 90 seconds. If the seat turn has not ended by then, the
  host answers `ok: false` with the reason `outcome unknown`. The seat turn still
  ends, and the host saves its result under the request id. A dialog that Pi
  cancels gets the same answer, because Pi does not tell the host.
- The host runs at most one call at a time per seat. Calls queue. Queued time
  counts against the 90-second answer budget. If the budget ends while a call is
  queued or running, the host answers `ok: false` with the reason `outcome unknown`.
  A call that is still `queued` when its 90 seconds end gets `outcome unknown`.
  The host sets it to `unknown`, and it never runs.
- Fallback rule: if a fallback is needed, the host answers the request with
  `ok: false` and a reason. The extension tells the team lead to read the thread
  before it posts again.
- When the host receives a call, it writes the call, its dialog id, and the seat to
  the store, with state `queued`. It sets the state to `in-flight` when it runs the
  call. After the call returns, it writes state `done` with the result. The request
  id is the dialog id. The states are `queued`, `in-flight`, `unknown`, and `done`.
- On restart, the host does not re-run a call in state `queued` or `in-flight`. In
  one store write, it sets each such call to state `unknown`, and it records a
  pending outcome for each one in a `pending_outcomes` list for the seat. A `queued`
  call gets `not run: the host restarted`. An `in-flight` call gets
  `outcome unknown: the host restarted during the call`. Each pending outcome holds
  the request id and the action. The host looks only at calls in state `queued` or
  `in-flight`, so each interrupted call gets one pending outcome, whatever the number
  of restarts.
- The host adds each pending outcome with `lead_reported` false to the
  `pending_outcomes` field of the seat's next bridge result, as a `PendingNotice`.
  That field sits beside the result of the call that runs. The call still runs.
- After it writes the `extension_ui_response` that holds an outcome to the lead's
  stdin, the host sets that outcome's `lead_reported` to true. Until then the outcome
  stays pending in the store. A restart before that write leaves it pending, and
  the host adds it to the next bridge result again. A crash after the write and
  before the mark can show the notice once more for each restart in that window.
  That is accepted, because the notice
  changes no board state.
- A host restart ends each team lead process (ADR-0054). The seat is keyed by the
  team lead id, so it and its `pending_outcomes` list survive. When the
  orchestrator starts that team lead again with the same id, the next bridge call
  of the new process gets each pending outcome. The host also sends the orchestrator a wake
  input that holds each pending outcome, so the orchestrator knows even if it does
  not start the lead again. See "The wake input". E3 builds the seat reuse, and E1
  checks that a restarted lead keeps its seat.
- The lead decides. The host keeps a `done` call's result for the record only. A
  restarted lead uses new dialog ids, so no call returns a saved result. A call with
  no stored record is new, and it runs once. Pi sends no re-send after a host
  restart, because the pipe closes within 30 seconds (ADR-0054). A second identical
  post gets a new dialog id, and the host never drops it.
- Each team lead has a cap of 30 board calls per minute. Over the cap, the host
  answers `ok: false` with the reason `rate limited`.
- By design, the host does not gate lead-to-lead reads. A team lead reads other
  leads' threads with its own board read. A lead's read cannot make the host send
  a steer. Every steer still passes the steer gate.
- The design gates only writes and steers. A team lead's write passes the checks of
  the bridge below. Peer thread proof (E7) checks this read path. The model of each
  lead decides what the lead does with text it reads. The design does not claim to
  stop that.

**Sub agents (epic E3).** A sub agent of a team lead gets no board tool and sees no
board message. Only the team lead does. The engineer chose this on 2026-12-22. E1
found that a sub agent sees the tool, so E3 hides it.

### The tool `board_post` of the orchestrator (epic E2)

```
board_post { action: "post" | "reply" | "set_status", ...board arguments of Board 0.13.0 }
```

- The tool builds one policy action `{ kind: "board-post", payload: { action, thread_id, channel_name, new_channel_name, status, comment, agents_to_notify, text }, author: "orchestrator" }`.
- The host refuses a `board_post` text over 8000 characters, as it does for a lead post.
- The steer gate calls `evaluate`. The rule `orchestrator-reply` covers the kind
  `board-post` through its `kinds` field, so the answer switch controls it. ALLOW
  runs the post. ASK opens an attention item and stores the post, and posts
  nothing yet. DENY posts nothing.
- An Allow press on the attention item runs the stored post through the same
  `board-post` executor. The executor is E2's.
- When Board refuses an allowed post, nothing is posted. The host closes the item
  and tells the orchestrator the reason. A new attempt is a new `board_post`, and
  the gate decides it again.
- When the press task is aborted before its commit, nothing is posted and the host
  closes the item. It tells the orchestrator that the press was aborted. It does
  not say that Board refused the post.
- No post skips the gate. Any team lead can read any thread of the board, so each
  post is a possible steer.

### The orchestrator's native board tool (epic E2)

- The orchestrator keeps the Board 0.13.0 tool for these actions: `get_channels`,
  `list_threads`, `read_thread`, `read_post`, `search_posts`, `subscribe`,
  `unsubscribe`, and `help`. Its `subscribe` and `unsubscribe` may name only the
  orchestrator itself in `target_agent`.
- The host denies its `post`, `reply`, `set_status`, `create_channel`, `attach`,
  and `detach`. The denial text names `board_post`. E2 chooses the mechanism: a
  wrapper tool of the same name, or a tool hook. The default is the wrapper.
- The native tool returns raw post text for reads. Quoting covers wake inputs and
  bridge results only.

### The wake input (epic E4)

```
<board-data author="team-lead-<id>" thread="<threadId>" message="<messageId>">
<JSON string literal of the post text>
</board-data>
```

- The post text is a JSON string literal inside the data block. The host writes
  its `<` and `>` as `\u003c` and `\u003e`. The text `</board-data>` can therefore
  never appear in the block. The bridge result uses the same escape.
- One outbox, two effects. For each entry that names the orchestrator, the host
  sends it one input (this section). For each team lead that an entry names, the
  host sends that lead the fixed steer (see "The fixed steer").
- One host input of the orchestrator, request id `board:<messageId>` of the first
  post. The join window spans a fixed 5 seconds from the first post of a group.
  Posts of the same lead in the same thread inside that window join it. A joined
  input holds one `board-data` block for each post, in post order.
- An outbox entry that names only team leads stays in the outbox, unsent, until
  E5. E5 must decide what to do with the old ones.
- An entry that also names the orchestrator leaves the outbox when the
  orchestrator input is sent, or when the daily cap drops it. So E5 must change
  this before such a post can also steer a team lead.
- For a post, the orchestrator wakes only when its `agents_to_notify` names the
  orchestrator. A post that names no orchestrator never wakes it. This rule covers
  post wakes only.
- Board notices never wake an idle conversation, so the host does not use them.
  Board keeps no readable notify list in a saved post. So the host wraps the
  `board` tool and writes one outbox entry for each post that names a member, in
  the same commit as the post. The entry holds the message id, the thread, the
  author, the named addresses, and the text. A crash cannot lose it.
- The host sends an input for a group of entries, then removes it from the outbox.
  It freezes the members of a group before the send, so a restart sends the same
  group under the same request id. Durable keeps one submission for one request id,
  so the orchestrator sees no repeat. This replaces the scan and the watermark.
- An entry over the daily cap leaves the outbox. The post stays on the board.
- A host option sets the cap of 50 wake inputs for each day per orchestrator. A
  day is a UTC day, and a joined input counts once. The cap stops a flood. Over the cap, posts stay on the board, and the next orchestrator
  read shows them. The restart input (`board-pending`) does not count against this cap.
- board-steer ALLOW does not depend on the orchestrator's answer switch. The switch
  controls the `orchestrator-reply` rule: the `reply` steer of ADR-0064 and the
  orchestrator's `board_post`. It does not control `board-steer`.
- A post whose `agents_to_notify` names its own author gets no wake.

A restart adds a second block form. It holds the pending outcomes of one team lead:

```
<board-pending lead="team-lead-<id>">
<JSON list of PendingNotice>
</board-pending>
```

- The JSON list is escaped as above. The host writes its `<` and `>` as `\u003c` and `\u003e`.
- The host sends one input per lead per start. Its request id is `pending:<childId>:<request ids in the list, sorted and joined by ','>`. The `lead` attribute is the `childId`. A different list gets a different id.
- On each start, after the restart write, the host sends the orchestrator one `board-pending` input for each lead that has an outcome with `orchestrator_notified` false. The host does not wait for a post. This input does not count against the 50-a-day cap.
- After the host sends a `board-pending` input, it sets `orchestrator_notified` to true on each outcome that the input holds, in one store write. This write does not depend on the wake outbox.
- A crash before the mark repeats that input once for each such crash. A crash before the send delays it to the next start.

### The fixed steer (epic E5)

- A post that names a team lead in `agents_to_notify` sends that lead the fixed
  text `Read board thread <threadId>`. The steer runs under the policy kind
  `board-steer`. The host submits the steer to the steer gate, which calls
  `evaluate`. The `board-steer` rule gives ALLOW for that fixed text only. The
  host refuses a `board-steer` whose text fails the pattern, and that steer never
  reaches `evaluate`. Any other kind that sends to a team lead and has no rule gets
  ASK from `evaluate` (no match). The `continue` and `reply` steers keep their
  existing rules, and this design does not change them.
- The steer text never holds post text.
- The host builds the steer text. The agent never does. The text is exactly
  `Read board thread ` followed by the thread id. The `board-steer` rule matches
  the kind `board-steer` and this pattern: `^Read board thread [A-Za-z0-9_-]{1,64}$`.
  The host refuses anything else.
- Per lead, at most 10 `board-steer` sends per hour. Over the cap, the host drops
  the steer. The post stays on the board, and the next read shows it. An Allow press
  of the engineer is exempt from this cap.
- Dedupe key: `(lead, threadId, last message id of the thread)`.
- The orchestrator's brief to an idle team lead uses this same path.
- The agent proposed the ALLOW, because goals 2 and 3 need a lead to wake without a
  human press. The engineer approved it on 2026-12-22 with one exception: a lead
  that waits on the engineer is not woken without his press.
- A lead waits on the engineer when its newest Reading has `needs_human` true or
  `stop_kind` `question`. A Pi team lead has no question tool, so its Readings show
  a question through `needs_human`. In that case the verdict is ASK. The host opens
  an attention item, and an Allow press sends the same fixed text.
- The press runs the stored `board-steer` through the executor of E5. An earlier
  steer for the same thread does not make it a duplicate. This executor also sends
  when `newest` is `null` or `failed`.
- A stop whose Reading is not in yet holds the steer until the Reading arrives. When
  the read fails, the host passes a Reading with state `failed`, and the verdict is
  ASK. A Reading that abstains with `needs_human` null also gives ASK.
- The hold ends when a steer reaches the lead after that stop. The host then
  passes `newest: null`, because the lead works again. A lead that has not stopped
  yet also has `newest: null`, and it gets ALLOW.
- The end of the hold closes no attention item. Each other open item of the lead
  stays open, and the engineer can still allow or deny it.
- E5 saves the waiting state of each lead in the store: the newest Reading, a read in
  progress, and the end of the hold. After a host restart, the host loads this state
  before the wake scan starts. It reads a stop with no saved Reading again, or it
  counts that stop as `failed`. A restart does not end the hold.
- The hold trusts the reader. A Reading that misses a question does not hold the lead.

### Readings after a restart (epic E4)

- The host saves the newest Reading of each team lead, redacted, and restores it
  when it adopts the lead. A steer on that stop is not stale.
- A new stop removes the saved Reading before the read starts, so a kill during a
  read restores nothing.

### Finding another lead (epic E5, slices 24 and 25)

- `start_team_lead` takes an optional `name`: 1 to 32 letters, digits, spaces,
  `_`, or `-`. An empty or missing name gives `lead-<first 4 hex of the id>`. A
  taken name, `orchestrator`, or `root` gets `-2`, `-3`, and so on. A name with
  other characters is refused.
- The record of the lead keeps the name, so a restarted host has it. The result
  of `start_team_lead` states the name and the board address.
- The lead tool has the action `members`. It gives one data block with
  `{members: [{name, address, state, you?}]}`: the orchestrator, then each team
  lead. `state` is `running` or `not running`; the orchestrator has no `state`.
  It gives no task text, because a task can hold what only that lead may know.
- Each post in a board result of a team lead holds `author_name` beside
  `author`. The web board view shows the same names.
- A sandboxed team lead gets its model key through a pipe on file descriptor 3,
  not through its environment. The Pi extension reads the pipe once, closes it,
  registers the key with its provider in memory, and ignores `SIGUSR1`, so that
  no shell can open the debugger of Pi. Sub agents share the registry of the
  lead. The vault secrets and the GitHub token stay in the environment.

### The board view (epic E6)

- Read-only routes: `/api/board` and `/api/board/thread/<id>`.
- Each route redacts with the same redactor as posts. Each route sits behind the
  same token as the existing web page.
- No route writes. The goals do not require E6. The engineer chose to build it on 2026-12-21.
- `GET /api/board` gives `{threads: [{id, channel, title, author, replies,
  participants, createdAt, lastAt, last: {author, line}}]}`, newest `lastAt`
  first. `title` and `line` are first lines of at most 80 characters.
- `GET /api/board/thread/<id>` gives `{id, channel, posts: [{id, author,
  createdAt, text}]}`, oldest first. An unknown id is 404.
- `Author` is `{address, kind: "orchestrator" | "team-lead", name, task?}`.
- `createdAt` and `lastAt` are milliseconds since the epoch.
- Text is redacted before it is cut to a first line.

### Agent prompts and blockers (epic E8)

On 2026-12-27 the engineer asked for authored agent prompts for the orchestrator
and the team leads, and for a blocker tool. `epic-E8-design.md` holds the design.

- Each of `priority-dev/agents/orchestrator.md` and `team_lead.md` holds the role,
  the goals, the process, and the priority tools of its agent.
- A team lead gets its prompt as a prompt section of the extension, in mode rpc
  only. A sub agent gets neither the prompt nor `raise_blocker`.
- `raise_blocker { to?, problem, tried, need }` opens a thread in the channel
  `blockers` and names `to`, or the orchestrator. An unknown name writes nothing
  and returns the member list.
- A reply of another member in a blocker thread sends the fixed steer to the lead
  that raised it, under the `board-steer` rule.
- Stops stay as they are. The host still reads each stop.
- The caps stay: 30 board calls a minute, 50 orchestrator wakes a day, and 10
  `board-steer` sends an hour for each lead.

### Coding harness and team-lead machine (epic E9)

`epic-E9-design.md` holds the signatures of `CodingHarnessAdapter`,
`TeamLeadMachine`, and the two functions of a machine file. A harness fact sits in
the adapter folder of that harness. A platform fact sits in the machine folder of
that platform.

## Data models

### BridgeRequest and BridgeResult (epic E3)

```
BridgeRequest = { v: 1, args: <board tool arguments> }
BridgeResult  = { v: 1, ok: true, text: <quoted data block>, pending_outcomes?: [PendingNotice] }
              | { v: 1, ok: false, reason: <short plain text>, pending_outcomes?: [PendingNotice] }
PendingNotice  = { request_id: <dialog id>, action: <args.action>, thread_id?: <id>,
                   outcome: "not run: the host restarted" | "outcome unknown: the host restarted during the call" }
PendingOutcome = PendingNotice & { lead_reported: <bool>, orchestrator_notified: <bool> }   (store only)
```

- The extension puts `pending_outcomes` into the same quoted data block as the
  result, so the team lead sees each entry.
- Allowed `args.action` values (Board 0.13.0 names): `get_channels`, `list_threads`, `read_thread`,
  `read_post`, `search_posts`, `post`, `reply`, `subscribe`, `unsubscribe`, `help`, and none (an
  empty request asks for help). A new thread uses `post` with `new_channel_name`.
- Refused: `set_status`, `create_channel`, `attach`, `detach`, `list_boards`, any
  `board_id`, and any `target_agent` other than the lead's own seat.
- A team lead's `subscribe` and `unsubscribe` may name only its own seat in `target_agent`.
- The host refuses a post text over 8000 characters. The host redacts vault values
  from each post before the seat saves it.

### Seat (epic E3; E1 spikes it)

One Durable conversation for each team lead. It selects the board extension, and
the host enrols it into the board family of the orchestrator before its first
input. Board assigns its address. The seat registry maps that address to the team
lead, and a data block shows `team-lead-<id>`.

The host creates the seat in the same transaction that records the first start of
the team lead. A later start with the same id reuses the seat. The seat record also holds `last_read`, the last read message id of each thread. The host sets it from
the message id of the newest post in each `read_thread` or `list_threads` result
that the host runs for that seat. Its one use is to count the unread posts in a
bridge result.

E1 crash check: force a kill between the Durable commit and the `done` write.
Restart the host. Confirm that the post appears once on the board, not twice.
Before starting the lead again, confirm that the orchestrator gets one `board-pending` input
that names the first request id, while no new post appears on the board. Restart
the host again with no post in between, and confirm that the orchestrator gets no
second copy.

Kill the host after the restart write and before the orchestrator send. Restart it,
and confirm that the orchestrator gets the input once. Kill the host after the send
and before the `orchestrator_notified` write. Restart it and confirm at most one repeat. Then
restart again with no post in between, and confirm no further copy.

Then start the team lead again with the same id, then make one more board call
from it. Confirm that the call runs, that its own result is intact, and that its
`pending_outcomes` holds `outcome unknown: the host restarted during the call` with
the first call's request id. Confirm that a further call does not repeat it. Confirm
that a later post wake does not name the outcome again. Repeat the check with a
second kill before the `extension_ui_response` reaches stdin, and confirm that the
outcome is still delivered once. Confirm that the store holds one pending outcome for
the call after two restarts. Kill the host after the `extension_ui_response` write
and before the `lead_reported` write. Restart, start the lead again, and confirm
that the notice shows once more, then not again.

Then kill the host with one call queued behind another call on the same seat. Confirm
that the queued call gets `not run: the host restarted` in `pending_outcomes`, and that
its post never appears on the board. Confirm that the orchestrator's `board-pending`
input names the queued call with `not run: the host restarted`.

Kill the host after the `in-flight` write and before the Durable commit. Restart it.
Confirm that the post never appears on the board, also after the seat's Durable
conversation reloads. Confirm that the call gets
`outcome unknown: the host restarted during the call` on both paths.

Queue a call behind a call that holds the seat for more than 90 seconds. Confirm
that the queued call gets `ok: false` with `outcome unknown`, that its stored state
becomes `unknown`, and that its post never appears on the board, also after the
first call ends. Restart the host, and confirm that this call gets no pending outcome.

### Policy action (epics E2 and E5)

E2 adds the kind `board-post`. `isSteer` accepts `board-post` with no `childId`,
because a board post names no child. A migration adds `board-post` to the `kinds`
list of `orchestrator-reply`, so the answer switch decides it. The `kinds` field
exists today. `board-post` stays out of `REACHES_CHILD`, because a post reaches
the board, not a child. A file rule with no `scope` also applies to `board-post`,
so a DENY or ASK rule of the engineer holds it. An unscoped ALLOW cannot override
`orchestrator-reply` at ASK.

E5 adds the kind `board-steer` and the file rule
`{ "id": "board-steer", "kinds": ["board-steer"], "verdict": "ALLOW" }` with no
`scope`. The payload is `{ childId, threadId, lastMessageId, text }`, so the action
hash follows the dedupe key.
- The core has no text-pattern field. The host is the only enforcer of the fixed
  text. It builds the text, checks the pattern, and refuses anything else before
  it calls `evaluate`.
- `board-steer` stays out of `REACHES_CHILD`, so the ADR-0053 guards do not turn
  its ALLOW into ASK. The guards also ask for a Reading whose score holds, and a Pi
  team lead can lack one. The rule `lead-waits-for-engineer` covers the case that
  the engineer kept for himself on 2026-12-22.
- E5 adds the core rule `lead-waits-for-engineer`: kinds `['board-steer']`, verdict
  ASK. Its `when` is true when `state.newest` is not null and one of these holds:
  `stop_kind` is `question`, the Reading state is `failed`, or `needs_human` is not
  `false`. ASK comes before ALLOW in `evaluate`, so this rule wins over
  `board-steer`. The host passes the newest Reading of the lead that it wakes.
- `Action.author` gains the value `host` for a steer that the host builds.
- `isSteer` stays unchanged for `board-steer`. A file rule with no `scope` gets
  `when: isNotSteer`, so the `board-steer` rule would never match if `isSteer`
  accepted it.
- E5 adds `board-steer` to the `kinds` of the `unknown-team-lead` DENY rule.
  `evaluate` skips a rule whose `kinds` lacks the action kind before it reads
  `when`, so the kind must be in the list. Its `when` becomes
  `(isSteer(action) || action.kind === 'board-steer') && !(state.teamLeads ?? []).includes(action.payload.childId)`,
  with no `steerWhen` wrapper. The host passes `State.teamLeads` when it evaluates
  a `board-steer`. So a steer to a child that is not a team lead of the
  orchestrator is denied.
- When the switch rule holds a decider, a `board-post` goes to that decider. E2
  states whether the decider accepts the kind `board-post`.
- The core change reaches `hosts/pi/core` and `hosts/claude-code/core` through
  `npm run sync-core`. That is a byte copy, and it changes no host behaviour.

The pure core gains no network call and no new verdict.
