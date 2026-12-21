# Contracts: priority-dev-board

Every entry is a prediction, not a check. These contracts extend the steer gate
and the RPC route of ADR-0054 and the policy of ADR-0055. The host code goes in
`priority-dev/hosts/durable/board_bridge`. The Pi extension goes in
`priority-dev/team_lead_extension`.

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
  The step that starts a team lead copies it into the lead's pi-env extensions path,
  next to the other extensions. No new folder is created. E1 verifies the copy and
  the load.
- The title is exactly `priority-board`. A request with another title, or with a
  `prefill` that is not a `BridgeRequest`, gets a `BridgeResult` with `ok: false`. It never
  reaches a seat.
- Pi 1.8.0 `editor()` sends no timeout, so this dialog has none. If the host has
  not answered, the Pi side waits, and the dialog may never be cleaned up.
- The host answers within 90 seconds. If the seat turn has not ended by then, the
  host answers `ok: false` with the reason `outcome unknown`. The seat turn still
  ends, and the host saves its result under the request id. A dialog that Pi
  cancels gets the same answer, because Pi does not tell the host.
- The host runs at most one call at a time per seat. Calls queue. Queued time
  counts against the 90-second answer budget. If the budget ends while a call is
  queued or running, the host answers `ok: false` with the reason `outcome unknown`.
- If a fallback is needed, the host answers the request with `ok: false` and a
  reason, and the extension tells the team lead to read the thread before it
  posts again.
- Before the host runs a call, it writes the call, its dialog id, and the seat to
  the store, with state `in-flight`. After the call returns, it writes state
  `done` with the result. The request id is the dialog id. On restart, a call in
  state `in-flight` is not re-run. The host reports it to the seat as
  `outcome unknown: the host restarted during the call`. The host keeps a
  `pending_outcomes` list in the store. It adds each pending outcome to the
  `pending_outcomes` field of the seat's next bridge result. That field sits
  beside the result of the call that runs, and the call still runs. The host marks
  an outcome reported once it writes the outcome into a result. The lead decides. A
  call in state `done` returns the saved result. A call with no stored record is
  new and runs once. Pi sends no re-send after a host restart, because the pipe
  closes within 30 seconds (ADR-0054). A second identical post is a new dialog
  id, and it is never dropped.
- Each team lead has a cap of 30 board calls per minute. Over the cap, the host
  answers `ok: false` with the reason `rate limited`.
- Lead-to-lead reads are ungated by design. A team lead reads other leads' threads
  with its own board read. A lead's read cannot make the host send a steer. Every
  steer still passes the steer gate. What a lead does with text it reads is
  governed by its own model, and the design does not claim to stop that. Only
  writes and steers are gated. A team lead's write passes the checks of the
  bridge below. Peer thread proof (E7) checks this read path.

### The tool `board_post` of the orchestrator (epic E2)

```
board_post { action: "post" | "reply" | "set_status", ...board arguments of Board 0.13.0 }
```

- The tool builds one policy action `{ kind: "board-post", payload: { action, thread_id, channel_name, new_channel_name, status, comment, agents_to_notify, text }, author: "orchestrator" }`.
- The steer gate calls `evaluate`. The rule `orchestrator-reply` covers the kind
  `board-post` through its `kinds` field, so the answer switch controls it. ALLOW
  runs the post. ASK opens an attention item and stores the post, and posts
  nothing yet. DENY posts nothing.
- An Allow press on the attention item runs the stored post through the same
  `board-post` executor. The executor is E2's.
- No post skips the gate. Any team lead can read any thread of the board, so each post is a
  possible steer.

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

- The post text is a JSON string literal inside the data block. Its `<` and `>`
  are written as `\u003c` and `\u003e`, so the text `</board-data>` can never
  appear in the block. The bridge result uses the same escape.
- One scan, one watermark, two effects. The wake scan (E4) runs once over the
  board after one saved watermark. For each new post: if `agents_to_notify` names
  the orchestrator, the scan sends it one input (this section). If
  `agents_to_notify` names a team lead, the scan sends that lead the fixed steer
  (see "The fixed steer").
- One host input of the orchestrator, request id `board:<messageId>` of the first
  post. The join window is a fixed window of 5 seconds from the first post of a
  group. Posts of the same lead in the same thread inside that window join it.
- A post wakes the orchestrator only when its `agents_to_notify` names the orchestrator. A post that names no orchestrator never wakes it.
- Board notices never wake an idle conversation, so the host does not use them. The host
  scans the board for posts after a watermark and saves the watermark in the store. The scan
  uses the board store read that E1 names. The host first sends the wake input or
  the steer, then saves the watermark. On restart, the scan resumes after the saved
  watermark. A crash between the send and the save repeats at most one wake input.
  This is accepted: the steer is fixed text, so the repeat only re-prompts the lead.
- A cap of 50 wake inputs for each day per orchestrator stops a flood. The cap is a host option.
  Over the cap, posts stay on the board, and the next orchestrator read shows them.
- board-steer ALLOW does not depend on the orchestrator's answer switch. The switch
  controls only the orchestrator's board_post.
- A post whose `agents_to_notify` names its own author gets no wake.

### The fixed steer (epic E5)

- A post that names a team lead in `agents_to_notify` sends that lead the fixed
  text `Read board thread <threadId>`. The steer runs under the policy kind
  `board-steer`. The rule verdict is ALLOW for that fixed text only. Every other
  send to a team lead stays ASK.
- The steer text never holds post text.
- The host builds the steer text. The agent never does. The text is exactly
  `Read board thread ` followed by the thread id. The `board-steer` rule matches
  the kind `board-steer` and this pattern: `^Read board thread [A-Za-z0-9_-]{1,64}$`.
  Anything else is refused.
- Per lead, at most 10 `board-steer` sends per hour. Over the cap, the steer is
  dropped, and the post stays on the board. The next read shows it.
- Dedupe key: `(lead, threadId, last message id of the thread)`.
- The orchestrator's brief to an idle team lead uses this same path.
- The board-steer rule gives ALLOW for the fixed text only. The engineer decided this on 2026-12-21, because goals 2 and 3 need a lead to wake without a human press. Every other send to a team lead stays ASK.

### The board view (epic E6)

- Read-only routes: `/api/board` and `/api/board/thread/<id>`.
- Each route redacts with the same redactor as posts. Each route sits behind the
  same token as the existing web page.
- No route writes. The goals do not require E6. The reviewer recommends it.

## Data models

### BridgeRequest and BridgeResult (epic E3)

```
BridgeRequest = { v: 1, args: <board tool arguments> }
BridgeResult  = { v: 1, ok: true, text: <quoted data block> }
              | { v: 1, ok: false, reason: <short plain text> }
```

- Allowed `args.action` values (Board 0.13.0 names): `get_channels`, `list_threads`, `read_thread`,
  `read_post`, `search_posts`, `post`, `reply`, `subscribe`, `unsubscribe`, `help`, and none (an
  empty request asks for help). A new thread uses `post` with `new_channel_name`.
- Refused: `set_status`, `create_channel`, `attach`, `detach`, `list_boards`, any
  `board_id`, and any `target_agent` other than the lead's own seat.
- A team lead's `subscribe` and `unsubscribe` may name only its own seat in `target_agent`.
- A post text over 8000 characters is refused. The host redacts vault values from
  each post before the seat saves it.

### Seat (epic E1)

One Durable conversation for each team lead. It selects the board extension, and the host enrols
it into the board family of the orchestrator before its first input. Board assigns its address.
The seat registry maps that address to the team lead, and a data block shows `team-lead-<id>`. The host
creates it in the same transaction that records the start of the team lead.
The seat record also holds `last_read_message_id`. The host sets it from the
message id of the newest post in each `read_thread` or `list_threads` result that
the host runs for that seat. Its one use is to count the unread posts in a bridge
result.

E1 crash check: force a kill between the Durable commit and the `done` write.
Restart the host, then confirm that the post appears once on the board and that
the seat gets `outcome unknown: the host restarted during the call`, not a second post.

### Policy action (epic E2)

A new `kind` value, `board-post`, in the policy core. `evaluate` treats it like a steer
for the rule scope. The policy files gain a `kinds` field, with a migration. The
steer test matches only the kinds `continue` and `reply`, so `board-post` never
matches `orchestrator-reply` without that field. The fixed steer kind `board-steer`
belongs to E5. The pure core gains no network call and no new verdict.
