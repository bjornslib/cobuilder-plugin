# Rubric: Slice 9 — Multi-client sync, live streaming, and `whenBusy: "steer"` co-steering

Feature: durable-native-leverage
Epic: durable-native-leverage/D3
Slice goal: Multiple browser tabs, CLI clients, and Telegram stay synchronized on live assistant streaming and presses, and authorized operators can steer an active run mid-flight via `whenBusy: "steer"` without weakening `engineerGrant`.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Multi-client live streaming and state synchronization [CRITICAL]
**Must be true:** Two simultaneous Chord `webSocketLink` clients (browser tabs or CLI) receive identical live assistant stream updates and reflect a press or close performed on either client or Telegram within one commit cycle.
**Evidence to check:**
- Run `engineer_channels/multi_client_steer.test.ts` with two connected Chord clients and a simulated Telegram press.
**Scoring:**
- 1.0 — both clients stay synchronized on live assistant text and press state changes
- 0.5 — press syncs across clients, but live assistant streaming requires run completion
- 0.0 — clients diverge or miss live updates

### C2 — `whenBusy: "steer"` mid-run co-steering across surfaces [CRITICAL]
**Must be true:** Sending an operator message from a browser tab, CLI, or Telegram while the orchestrator run is busy submits `{ type: "input", whenBusy: "steer" }` and steers the active run cleanly without rejecting or dropping the message.
**Evidence to check:**
- Inspect `conversation_host/host_input.ts`, `chord_host.ts`, and `telegram_gateway.ts`.
- Run tests steering an active orchestrator turn mid-tool-round and asserting the steer reaches the run.
**Scoring:**
- 1.0 — `whenBusy: "steer"` succeeds from Chord, HTTP, and Telegram mid-run
- 0.5 — works from HTTP/Chord, but Telegram still queues `followUp` only
- 0.0 — mid-run steer fails, drops input, or corrupts active run state

### C3 — Epic E1 `engineerGrant` holds under `whenBusy: "steer"` [CRITICAL]
**Must be true:** A mid-run `whenBusy: "steer"` input from an unauthenticated source or forwarded Telegram message is never treated as an engineer entry, and a turn started by a stop or Board notice does not gain secret/repo grants unless an authenticated engineer input explicitly names them.
**Evidence to check:**
- Run `secret_sharing/co_steer_grant.test.ts` and `secret_sharing/engineer_grant.test.ts`.
**Scoring:**
- 1.0 — all grant isolation tests pass under concurrent `whenBusy: "steer"`
- 0.0 — mid-run steer leaks or widens secret/repo grants improperly

## Regression check

- `whenBusy: "followUp"` behavior for automated host wakes (`board_wake`, stop delivery) stays intact so automated wakes do not hijack engineer turns improperly.
- Vault redaction applies to all streamed chunks across every client.

## Out of scope — do not penalise

- `section(...)` and `wrapTool(...)` extension refactoring (Slice 10)
- Full upgrade compatibility suite (Slice 11)
