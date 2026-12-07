# Contracts: priority-dev-vision

Every entry is a prediction, not a check. These contracts extend the
orchestrator contracts of `priority-dev-pi-extension` (ADR-0053), which
moved into this program with epics E4 to E6. Spikes E1, E2, and E4 confirm
or replace them.

## Endpoints

### Host ingress (spike E1, route R2)

```
POST /v1/orchestrators/{orchestratorId}/inputs
Authorization: Bearer <token for one team lead>
Body: ChildReading
```

- The gateway in the host process checks the token, then calls
  `conversation(orchestratorId).submit({ type: "input", content, whenBusy: "followUp", requestId })`.
  A follow-up wakes an idle orchestrator.
- `requestId` is `child.reading:<sessionId>:<leafId>`. A repeat post stores
  one input, also after a host restart.
- The Pi package's stop hook posts after `priority read` returns. On a failed
  post it retries with the same `requestId`.
- Route R1 needs no endpoint. The stop hook of a Durable team lead admits the
  same input inside the host.

### The `session_transcript` tool (epic E4)

```
session_transcript({ ref, from?, to?, search?, maxBytes? })
  -> { entries: TranscriptRecord[], truncated: boolean }
```

- `ref` comes from `child.reading.transcriptRef`.
- For R2, the tool reads the session file on the team lead's machine through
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
  transcriptRef: { route: "R1" | "R2", machine?: string, sessionFile?: string, conversationId?: string }
}
```

The orchestrator reads the Reading and `lastResponse` first. It calls
`session_transcript` only when these are not enough.

### Unchanged from ADR-0053

`child.question`, `orchestrator.answer`, `evaluate`, `Decision`, and the
authorization record keep their shapes from
`docs/architecture/designs/priority-dev-pi-extension/contracts.md`. The
actuator sends with `submit` (`whenBusy: "steer"`, `requestId` set to the
action hash) or `harness.signal`. For R2, the actuator reaches the Pi
session through its host adapter.
