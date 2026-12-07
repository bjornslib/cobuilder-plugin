# Contracts: priority-dev-vision

Every entry is a prediction, not a check. These contracts extend the
orchestrator contracts of `priority-dev-pi-extension` (ADR-0053), which
moved into this program with epics E4 to E6. Spikes E1, E2, and E4 confirm
or replace them.

## Endpoints

### The three team-lead routes (probe E4 picks one)

| Route | Team lead | Stop reaches the orchestrator | Steer reaches the team lead |
|---|---|---|---|
| R1 | A Durable conversation in the host. Its tools run on the coding machine through pi-env. | Its `onYield` or `afterRun` hook task runs `priority read` and admits `ChildReading` as a follow-up input. | `conversation.submit({ whenBusy: "steer", requestId })` in the host. |
| R2a | `pi --mode rpc --session <file>` on the coding machine, started by the host with pi-env `openProcess`. | The host reads `agent_settled` on stdout, runs `priority read` on that machine through pi-env, and admits `ChildReading`. | The host writes `{"type":"steer","message":...}` to stdin. Pi answers `disposition: "queued"`. |
| R2b | A free-standing Pi session with the Pi package. | The package's `agent_settled` hook runs `priority read` and posts `ChildReading` to the host ingress. | The package long-polls the host for steers, then calls `pi.sendUserMessage(text, { deliverAs: "steer" })`. |

Sources: Pi `coding-agent/docs/rpc-commands.md` (`steer`), `json.md`
(`agent_settled`), `extensions.md` (`deliverAs`), and pi-env
`env/README.md` (`openProcess`). In R2a, a dropped pi-env link kills the Pi
process within 30 seconds. The session file stays, and the host starts the
process again on that session.

### Host ingress (route R2b)

```
POST /v1/orchestrators/{orchestratorId}/inputs      body: ChildReading
GET  /v1/team-leads/{sessionId}/steers?cursor=N&wait=25
Authorization: Bearer <token for one team lead>
```

- The gateway checks the token, then calls
  `conversation(orchestratorId).submit({ type: "input", content, whenBusy: "followUp", requestId })`.
  A follow-up wakes an idle orchestrator.
- `requestId` is `child.reading:<sessionId>:<leafId>`. A repeat post stores
  one input, also after a host restart.
- The long poll follows the adapter-host rule of priority-dev
  (`components.md` section 3.4): the team lead pulls, and it opens no port.

### The `session_transcript` tool (epic E4)

```
session_transcript({ ref, from?, to?, search?, maxBytes? })
  -> { entries: TranscriptRecord[], truncated: boolean }
```

- `ref` comes from `child.reading.transcriptRef`.
- For R2a and R2b, the tool reads the session file on the team lead's machine through
  pi-env `RemoteExecutionEnv`, and the `pi` transcript adapter parses it.
- For R1, the tool reads the conversation entries from the host store.
- It reads only. It never writes to the team lead's session.

## Data models

### ChildReading (replaces `child.reading` of ADR-0053)

```
ChildReading = {
  type: "child.reading",
  childId: string,             # the team lead
  sessionId: string,
  leafId: string,
  reading: Reading,            # from priority read, with the digest and the cards
  readingHash: string,
  lastResponse: string,        # the full last agent response, not cut
  transcriptRef: { route: "R1" | "R2a" | "R2b", machine?: string, sessionFile?: string, conversationId?: string }
}
```

The orchestrator reads the Reading and `lastResponse` first. It calls
`session_transcript` only when these are not enough.

### The steer tool and its gate (epics E5 and E6)

```
steer_team_lead({ childId, text, followsD1: boolean, stepIds?: number[] })
```

- D1, the compiled DSPy program behind `priority read`, proposes steps in
  each Reading. The orchestrator decides. It may send a proposed step, edit
  it, or send another action. `followsD1` records which.
- A `beforeTool` hook runs `evaluate(action, state)` from
  `priority-dev/core/policy_execution`. ALLOW lets the tool send by the
  route of the child. ASK or DENY blocks the call and opens an attention
  item for the engineer.
- The hook writes the authorization record before the send. The record now
  also holds `followsD1`.
- This replaces the separate advisor and actuator of ADR-0053. The tool is
  the one place that sends to a team lead.

### Unchanged from ADR-0053

`child.question`, `evaluate`, `Decision`, and the authorization record keep
their shapes from
`docs/architecture/designs/priority-dev-pi-extension/contracts.md`. The
`requestId` of a steer is the action hash, so a retry sends once.
