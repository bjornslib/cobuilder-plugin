# Epic Technical Solution Design: E2 — HTTP decider rule

Feature: policy-deciders
Epic ID: policy-deciders/E2

## Scope and Intent

A file rule may carry a decider: an HTTP endpoint that answers ALLOW, ASK, or
DENY for one steer. `evaluate` stays pure and sync in the shared core. For a
winning DECIDE rule it returns ASK plus a `decider` field. The steer tool of the
Durable host asks the decider before it sends. Every failure gives ASK. The Pi
and Claude Code hosts do not change.

## Files Touched

- `priority-dev/core/policy_execution/`
  - `policy_file.ts` and `policy_file.test.ts`
  - `evaluate.ts` and `evaluate.test.ts`
  - `priority_policy.ts` and `priority_policy.test.ts`
- `priority-dev/hosts/pi/core/` and `priority-dev/hosts/claude-code/core/` (by `npm run sync-core`)
- `priority-dev/hosts/durable/decider_call/`
  - `steer_decider.ts`
  - `decider_call.ts` and `decider_call.test.ts`
  - `decider_answer.ts` and `decider_answer.test.ts`
  - `decider_request.ts`
- `priority-dev/hosts/durable/steer_delivery/steer_team_lead_tool.ts` and its test
- `priority-dev/hosts/durable/steer_delivery/authorization_record.ts`
- `priority-dev/hosts/durable/steer_gate/steer_gate.ts`
- `priority-dev/hosts/durable/attention_notification/attention_item.ts`
- `priority-dev/hosts/durable/test_support/fake_decider.ts`

## Types & Signatures

See `03-program-design.md`, Types & signatures, and `contracts.md` of the
design. The rules of the core:

| Order | Verdict | Meaning |
|---|---|---|
| 1 | DENY | The first DENY rule wins. No call. |
| 2 | ASK | The first ASK rule wins. No call. A switch set to off is such a rule. |
| 3 | DECIDE | Gives ASK plus the `decider` field. Unless the rule has `"scope": "steer"`, the two guards run first as if the rule were an ALLOW. |
| 4 | ALLOW | As before, with the two guards. |
| — | No match | ASK (`no-match`) |

The rules of the decider call:

- The request is `DeciderRequest`. `last_response` is the last 2000 characters of the last response. The `summary` is `agentSummary` of the Reading, cut to 500 characters, or an empty string.
- `answerOf` reads `verdict` first. A `verdict` other than ALLOW, ASK, or DENY gives ASK. With no `verdict`, a numeric `allow_probability` from 0 to 1 gives ALLOW at or above `allow_at`, DENY under `deny_at`, and ASK between. Anything else gives ASK.
- `askDecider` never throws. A timeout (`AbortSignal.timeout(timeout_ms)`), a network error, a status that is not 2xx, and a body that is not JSON each give ASK with a `detail`. An `auth_env` that names an unset variable gives ASK with no call.
- The outcome `url` has no query string and no credentials. No key appears in an outcome or a log line.
- After the call, the steer tool still checks that `readingHash` names the newest Reading, because the call took time.

## Slice Decomposition

1. Slice 3, A rule asks a decider. Needs slice 1.
2. Slice 4, The gate asks the decider. Needs slice 3.

## Test Plan

- Slice 3: the tables of `Test plan` in `03-program-design.md` for `policy_file.test.ts` and `evaluate.test.ts`. A caller that ignores the `decider` field still sees ASK. `vendored_copy.test.ts` passes after `sync-core`. The Pi and Claude Code suites pass with no assertion changed.
- Slice 4: a fake decider (`node:http`) with a script of answers and delays. Host tests cover ALLOW, DENY, the probability form with `allow_at` and `deny_at`, each failure, the key sent as a Bearer header, an unset `auth_env`, a stale Reading after a slow decider, and the record and the item that name the decider.

## Risks & Open Questions

- A change of `evaluate.ts` reaches the Pi and Claude Code copies. Slice 3 proves that a file with no decider gives the same decisions as before.
- A slow decider holds the steer call up to `timeout_ms`. The orchestrator waits for the tool result, so a long timeout slows its answers. The default is 800 ms.
- Open: whether the guards must also run after the decider says ALLOW for a non-steer rule. The first build runs them before the call only.
