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
- The title is exactly `priority-board`. A request with another title, or with a
  `prefill` that is not a `BridgeRequest`, gets a `BridgeResult` with `ok: false`. It never
  reaches a seat.
- The dialog carries `timeout: 120000`. A cancelled or timed out dialog gives the tool a short
  error, and the host saves no post for it.
- The host derives the request id of the seat input from `(childId, id)`. Durable keeps the first
  input of a request id, so a repeat after a restart of the host writes no second post.

### The tool `board_post` of the orchestrator (epic E2)

```
board_post { action: "post" | "reply" | "status", ...board arguments }
```

- The tool builds one policy action `{ kind: "board-post", payload: { action, thread, channel, notify, text }, author: "orchestrator" }`.
- The steer gate calls `evaluate`. The rule `orchestrator-reply` covers the kind
  `board-post`, so the answer switch controls it. ALLOW runs the post. ASK opens an
  attention item and posts nothing. DENY posts nothing.
- No post skips the gate. Any team lead can read any thread of the board, so each post is a
  possible steer.

### The wake input (epic E4)

```
<board-data author="team-lead-<id>" thread="<threadId>" message="<messageId>">
<post text, escaped as data>
</board-data>
```

- One host input of the orchestrator, request id `board:<messageId>` of the first post.
  Posts of the same thread within five seconds join it.
- Board notices never wake an idle conversation, so the host does not use them. The host scans
  the board for posts after a watermark and saves the watermark in the store. A restart repeats
  no wake input.
- A cap of 50 wake inputs for each day stops a flood. The cap is a host option.

### The fixed steer (epic E4)

The text is always `Read board thread <threadId>`. It goes through the steer gate
under a policy rule of scope `steer`. The default verdict is ASK. The text never holds
post text.

## Data models

### BridgeRequest and BridgeResult (epic E3)

```
BridgeRequest = { v: 1, args: <board tool arguments> }
BridgeResult  = { v: 1, ok: true, text: <quoted data block> }
              | { v: 1, ok: false, reason: <short plain text> }
```

- Allowed `args.action` values: `list`, `read`, `search`, `post`, `reply`, `subscribe`,
  `unsubscribe`, and none (an empty request asks for help). `status`, `attach`, `detach`, and
  `board` (another board) are refused.
- A post text over 8000 characters is refused. The host redacts vault values from
  each post before the seat saves it.

### Seat (epic E1)

One Durable conversation for each team lead. It selects the board extension, and the host enrols
it into the board family of the orchestrator before its first input. Board assigns its address.
The seat registry maps that address to the team lead, and a data block shows `team-lead-<id>`. The host
creates it in the same transaction that records the start of the team lead.

### Policy action (epic E2)

A new `kind` value, `board-post`, in the policy core. `evaluate` treats it like a steer
for the rule scope. The pure core gains no network call and no new verdict.
