# Epic Technical Solution Design: E10 — Orchestrator

Feature: priority-dev-pi-extension
Epic ID: E10

## Scope and Intent

E10 builds the planned orchestrator in `priority-dev/orchestrator/`. It is a
TypeScript Durable Object app. A child agent stops, and its stop hook sends
`child.reading`. The advisor proposes one action. `evaluate` (E9, in
`priority-dev/core/policy_execution`) decides. An ASK or DENY opens an attention item,
and a notifier sends it to the engineer. An ALLOW goes to the actuator. The
actuator writes the authorization record, runs `evaluate` again, and sends
with `submit`, `steer`, or `signal`.

This epic follows the route that probe E8 (slice 17) names in
`priority-dev/probes/orchestrator-probe/probe-record.md`. The first
candidate is a container child that runs the Pi package. Its stop hook runs
`priority read` as a local process and sends the message over Durable Object
RPC. If the probe names the second candidate (a native Pi Durable extension),
the build stops, because that route needs a third transcript adapter. See
Risks.

Only one thing may send input that no person pressed: the actuator, after a
fresh `evaluate` that says ALLOW (ADR-0053). Every test in this epic runs
with a fake harness. No test reaches Cloudflare, Pi, a model, or the network.

## Files Touched

All paths come from `03-program-design.md`, E10 section, unless marked.

- `priority-dev/orchestrator/messages.ts`: the three message types.
- `priority-dev/orchestrator/child_hook.ts`: builds and sends `child.reading` and `child.question`.
- `priority-dev/orchestrator/advisor.ts`: proposes one action from a Reading.
- `priority-dev/orchestrator/notifiers.ts`: attention item and channel.
- `priority-dev/orchestrator/authorization_record.ts`: the record and the draft hash check.
- `priority-dev/orchestrator/actuator.ts`: second `evaluate`, send, at-most-once.
- `priority-dev/orchestrator/tests/{child_hook,advisor,notifiers,actuator,authorization_record}.test.ts` and `tests/fake_harness.ts`.
- `priority-dev/orchestrator/orchestrator_object.ts` and `tests/orchestrator_object.test.ts` (**added by this design**; 03 has no file that wires the steps together, see Risks 1).
- `priority-dev/orchestrator/package.json`, `tsconfig.json`, `vitest.config.ts` (**added**; 03 lists only the root `package.json` workspaces `core`, `hosts/pi`, `probes/host-probe`, so `npm test --workspace orchestrator` needs `orchestrator` added there, see Risks 2).
- `priority-dev/package.json`: add the workspace `orchestrator` (**changed**).
- `docs/architecture/contexts/priority-dev/boundary.yaml`: add the `orchestrator` module, as 03 says.

`evaluate`, `Action`, `State`, and `Decision` come from
`priority-dev/core/policy_execution/evaluate.ts` (E9). `draftOf` comes from
`priority-dev/core/cards_generation/draft_text.ts` (E5). E10 imports both and
re-implements neither.

## Types & Signatures

From `03-program-design.md`, kept as written:

```ts
export type ChildReading  = { type: 'child.reading';  childId: string; sessionId: string; leafId: string; reading: Reading; readingHash: string }
export type ChildQuestion = { type: 'child.question'; childId: string; taskId: string; signalKey: string; questions: Question[]; readingHash: string }
export type OrchestratorAnswer = { type: 'orchestrator.answer'; via: 'submit' | 'signal'; text?: string; taskId?: string; signalKey?: string; value?: unknown; operationId: string }
export type AuthorizationRecord = { readingHash: string; stepIds: number[]; draftHash: string; action_hash: string; state_digest: string; actor: string; rule_id: string; policy_hash: string; at: string }
export function authorize(action: Action, d: Decision, draft: string, reading: Reading, actor: string): AuthorizationRecord
export function actuate(rec: AuthorizationRecord, draft: string, again: Decision): Promise<'sent' | 'refused'>
```

`actuate` as written in 03 has no way to send or to write the record. This
design adds ports. They keep the actuator testable with a fake harness, and
they follow `core/host_ports.ts` (the actuator reaches the harness, the store,
and the clock only through ports):

```ts
// messages.ts
export function readingHash(r: Reading): string            // sha256 of canonical JSON; same Reading gives same hash
export function draftHash(draft: string): string           // sha256 of the draft text

// child_hook.ts
export type ChildLink = { send(m: ChildReading | ChildQuestion): Promise<void> }   // DO RPC in production, a fake in tests
export function reportStop(link: ChildLink, d: { childId: string; sessionId: string; leafId: string; reading: Reading }): Promise<void>
export function reportQuestion(link: ChildLink, d: { childId: string; taskId: string; signalKey: string; questions: Question[]; reading: Reading }): Promise<void>

// advisor.ts
export type AdvisorModel = (reading: Reading) => Promise<Action>      // the model call; a fake in tests
export function propose(model: AdvisorModel, reading: Reading): Promise<Action>   // a throw or a malformed Action gives ask_human, author orchestrator

// notifiers.ts
export type AttentionItem = { id: string; childId: string; level: 'N0' | 'N1' | 'N2'; verdict: 'ASK' | 'DENY'; rule_id: string; action_hash: string; readingHash: string; reason: string }
export type Channel = { send(item: AttentionItem): Promise<void> }
export function attention(channel: Channel, store: StorePort, childId: string, action: Action, d: Decision, reading: Reading): Promise<AttentionItem>  // one item per action_hash; a second call returns the stored item

// authorization_record.ts
export type RecordStore = { write(rec: AuthorizationRecord): Promise<void> }
export function authorize(...): AuthorizationRecord        // as above; pure, no write
export function draftMatches(rec: AuthorizationRecord, draft: string): boolean

// actuator.ts
export type HarnessPort = {
  submit(text: string, o: { whenBusy: 'steer'; operationId: string }): Promise<{ accepted: boolean }>
  signal(taskId: string, key: string, value: unknown): Promise<void>
}
export type Send = { via: 'submit'; text: string } | { via: 'signal'; taskId: string; signalKey: string; value: unknown }
export type ActuatorPorts = { harness: HarnessPort; records: RecordStore; store: StorePort; clock: ClockPort; evaluateAgain: () => Decision }
export function actuate(ports: ActuatorPorts, rec: AuthorizationRecord, draft: string, send: Send): Promise<'sent' | 'refused'>
```

`actuate` rules, in order:

1. `draftMatches(rec, draft)` false: return `'refused'`. Nothing is written or sent.
2. Write `rec` through `ports.records`. The write completes before the next step.
3. Call `ports.evaluateAgain()`. A verdict other than ALLOW, or an `action_hash` or `policy_hash` that differs from `rec`, gives `'refused'`.
4. Check the store key `sent:<action_hash>`. When it exists, return `'refused'`. Otherwise write an intent under that key, then send. The intent is written before the send. A crash between intent and effect never resends; a person decides.
5. Send with `harness.submit(text, { whenBusy: 'steer', operationId: action_hash })` or `harness.signal(...)`. Return `'sent'`.

Order check 1 before 2 follows the contract: the actuator hashes the draft
again and refuses a send on a mismatch. The record still exists for a refused
step 3 or 4, because it records the attempt. A step-1 refusal writes no
record, because no authorization was granted for that draft.

`State` for `evaluate` holds the newest Reading of the child. The
orchestrator object stores it under `reading:<childId>` and replaces it on
each `child.reading`. A Reading that is not the newest gives ASK in
`evaluate` (E9 owns that rule).

## Slice Decomposition

| Slice | Scope | Files |
|---|---|---|
| 19 — The orchestrator notifies | `messages.ts`, `child_hook.ts`, `advisor.ts`, `notifiers.ts`, `orchestrator_object.ts` (`childReading` method: store newest, advise, evaluate, attention on ASK or DENY), the workspace set-up, and the boundary entry. ALLOW stops at "ready for the actuator": slice 19 sends nothing. | `messages.ts`, `child_hook.ts`, `advisor.ts`, `notifiers.ts`, `orchestrator_object.ts`, `package.json`, `tsconfig.json`, `vitest.config.ts`, `tests/{child_hook,advisor,notifiers,orchestrator_object}.test.ts`, `tests/fake_harness.ts` |
| 20 — The orchestrator answers | `authorization_record.ts`, `actuator.ts`, and the ALLOW branch of `orchestrator_object.ts` that calls them. | `authorization_record.ts`, `actuator.ts`, `tests/{authorization_record,actuator}.test.ts`, change to `orchestrator_object.ts` and its test |

Slice 20 depends on slice 19 (messages, the store, the object) and on E9
(slice 18: `evaluate`).

## Test Plan

Command for both slices: `cd priority-dev && npm test --workspace orchestrator`.

The tests use a fake harness (`tests/fake_harness.ts`): an in-memory
`HarnessPort` that records each `submit` and `signal` call, an in-memory
`StorePort`, a fake `Channel`, a fake `ChildLink`, and a fake `AdvisorModel`.
The orchestrator object test constructs the class with these ports as plain
objects. It does not load `cloudflare:workers`. [INFERENCE: `miniflare` is not
needed; the object keeps its logic in plain functions that take ports.]

Slice 19:

- `child_hook.test.ts`: one stop gives one `child.reading` with the right `childId`, `sessionId`, `leafId`, and `readingHash`. A question gives one `child.question` with `taskId` and `signalKey`. The hash equals `readingHash(reading)`.
- `advisor.test.ts`: a fake model answer is returned as an Action. A throw gives `ask_human` with `author: 'orchestrator'`. A malformed answer gives `ask_human`.
- `notifiers.test.ts`: ASK and DENY each open one item with the rule id and `action_hash`. A second call with the same `action_hash` sends once. A destructive DENY gives level N0 and a plain ASK gives N2 (levels from `schemas.md` section 7).
- `orchestrator_object.test.ts`: a `child.reading` stores the newest Reading. An ASK or DENY decision calls the channel once and `harness.submit` and `harness.signal` zero times. A `child.reading` with a changed Reading replaces the stored one.

Slice 20:

- `authorization_record.test.ts`: `authorize` copies `readingHash`, `draftHash`, `action_hash`, `state_digest`, `rule_id`, and `policy_hash` from its inputs. `draftMatches` is true for the same text and false for any change, including one space.
- `actuator.test.ts`: the record write precedes the send (call order on the fake). `evaluateAgain` is called before each send. A draft changed after `authorize` gives `'refused'` and no send. A second `actuate` with the same `action_hash` gives `'refused'` and one send in total. A second verdict that is not ALLOW gives `'refused'`. An `operationId` equal to the `action_hash` reaches `submit`. A `signal` send passes `taskId`, `signalKey`, and `value`. The `sent:<action_hash>` intent exists before the send call.
- `orchestrator_object.test.ts` (extended): an ALLOW on `continue` reaches `submit` with `whenBusy: 'steer'`; an ASK still sends nothing.

Evidence for a validator: the run output of the command, and the call-order
assertion in `actuator.test.ts`. No live evidence is needed for E10.

## Risks & Open Questions

1. **No file wires the steps together.** `03-program-design.md` lists the child hook, advisor, actuator, and notifier, but no file that receives `child.reading` and calls them in order. This design adds `orchestrator_object.ts`. Settles it: the engineer or Gate 3 approves the file, or names another home. Reported to Main.
2. **The workspace `orchestrator` is not in the root `package.json` list of 03.** The manifest command `npm test --workspace orchestrator` needs it. This design adds it to `priority-dev/package.json`, `tsconfig.json`, and a test runner config. Settles it: slice 19 RED runs the command and sees it find the workspace.
3. **The route is not chosen yet (probe E8).** If the probe finds that a container child cannot reach the orchestrator, the second candidate (a native Pi Durable extension with an `afterRun` hook) needs a third transcript adapter. Then `child_hook.ts` changes and this design needs a revision. Settles it: `priority-dev/probes/orchestrator-probe/probe-record.md`.
4. **Pi Durable 1.6 and Cloudflare `agents` 0.34 are experimental.** Pi Durable "is experimental and its API can change in minor releases", and each `agents` release supports one Pi minor version. Pin `agents@0.34` and Pi `~1.6.1`. Rolling back to Pi 1.5 after a Pi 1.6 run is blocked. The local fake harness hides API drift. Settles it: a live check in the first deploy, outside this program. Sources: https://developers.cloudflare.com/agents/harnesses/pi/ and https://developers.cloudflare.com/changelog/post/2026-11-20-pi-harness-pi-1-6/ .
5. **`submit` and `signal` names are from the docs, not from a run.** The docs show `harness.submit(input, { operationId, whenBusy: "steer" })`, which makes a submission idempotent by `operationId` (a repeat returns `accepted: false`), and `harness.signal(taskId, Signal, key, value)` for a parked tool. `HarnessPort.signal` takes a key string here, so the real adapter must pass the Pi `Signal` object. Settles it: the probe record, which says which call the live run used. Source: https://developers.cloudflare.com/agents/harnesses/pi/extensions/ (parked tools).
6. **`submit` records the text as a user message.** The docs say Pi stores a submitted input as if the user typed it, unless an `entry` label is given. The actuator should pass `entry: { kind: 'app.orchestrator', data: { action_hash } }` so the child transcript marks the origin. Settles it: slice 20 GREEN adds the label to the real adapter; the fake harness need not check it.
7. **Idempotency crosses two layers.** The `sent:<action_hash>` check is ours. The `operationId` is Pi's. Either alone stops a second send; both together cover a crash between intent and effect. A lost send needs a person, as `components.md` section 3.2 says.
8. **Notifier channel is not chosen.** Web Push, Slack, and email are open (02-architecture.md, External). Slice 19 ends at the `Channel` port with a fake. A real channel is outside these two slices.
