# Rubric: Slice 20 — The orchestrator answers

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E10
Slice goal: An allowed action reaches the child with `submit`, `steer`, or `signal`, after the actuator writes the authorization record and runs `evaluate` again. A changed draft or a second send with the same action hash sends nothing
Test command: `cd priority-dev && npm test --workspace orchestrator`

## Criteria

### C1 — The authorization record is written before the send [CRITICAL]
**Must be true:** the record holds `readingHash`, `stepIds`, `draftHash`, `action_hash`, `state_digest`, `actor`, `rule_id`, `policy_hash`, and `at`, copied from the Reading, the Decision, and the draft. The actuator writes it before it calls `submit` or `signal`. A test proves the order on a fake that logs its calls.
**Evidence to check:** `tests/authorization_record.test.ts` (fields) and `tests/actuator.test.ts` (call order: record write, then evaluate, then send).
**Scoring:** 1.0 — fields and order tested. 0.5 — fields tested, order not. 0.0 — no test of the write before the send.

### C2 — `evaluate` runs again before each send [CRITICAL]
**Must be true:** the actuator calls `evaluate` a second time with fresh state before it sends. A second verdict that is not ALLOW, or an `action_hash` or `policy_hash` that differs from the record, gives `'refused'` and no send. The actuator imports `evaluate` from `core/policy_execution` and does not copy its rules.
**Evidence to check:** `tests/actuator.test.ts` with a second decision of ASK, of DENY, and of ALLOW with another hash. `grep -n "core/policy_execution" priority-dev/orchestrator/actuator.ts`.
**Scoring:** 1.0 — the re-run and each refusal tested. 0.5 — the re-run is tested, but only one refusal. 0.0 — the actuator sends on the first decision alone.

### C3 — A changed draft refuses [CRITICAL]
**Must be true:** the actuator hashes the draft again. When the hash differs from `draftHash` in the record (a change of one character counts), it returns `'refused'`, and it makes no call to `submit` or `signal`.
**Evidence to check:** `tests/authorization_record.test.ts` (`draftMatches` true and false) and `tests/actuator.test.ts` (changed draft, fake harness has zero calls).
**Scoring:** 1.0 — both tested. 0.5 — only `draftMatches`. 0.0 — no test of a changed draft.

### C4 — The same action hash sends once [CRITICAL]
**Must be true:** a second `actuate` with the same `action_hash` returns `'refused'`, and the fake harness shows one send in total. The actuator writes an intent under the action hash before it sends. The `operationId` passed to `submit` equals the `action_hash`.
**Evidence to check:** `tests/actuator.test.ts` with two calls in a row, and with a fake store that already holds the intent.
**Scoring:** 1.0 — one send for two calls, the intent before the send, and the `operationId` checked. 0.5 — one send for two calls, but the intent or `operationId` untested. 0.0 — a second call sends again.

### C5 — Each way of sending reaches the child
**Must be true:** an allowed `submit` carries the draft text with `whenBusy: 'steer'`. An allowed `signal` carries `taskId`, `signalKey`, and `value`. An ASK or DENY still sends nothing and opens an attention item (slice 19 behaviour is not broken). The orchestrator object routes an ALLOW to the actuator, and only an ALLOW.
**Evidence to check:** `tests/actuator.test.ts` and `tests/orchestrator_object.test.ts`. A mutation of the object (route an ASK to the actuator) fails a test.
**Scoring:** 1.0 — `submit`, `signal`, and the ASK path tested. 0.5 — one send path missing. 0.0 — only one path tested and the routing untested.

### C6 — Tests run locally and the send has one door
**Must be true:** `cd priority-dev && npm test --workspace orchestrator` passes with a fake harness and no network. Only `actuator.ts` calls `submit` or `signal`: `grep -rn "\.submit(\|\.signal(" priority-dev/orchestrator --include=*.ts` outside `tests/` finds only `actuator.ts`.
**Evidence to check:** run the command and the grep.
**Scoring:** 1.0 — passes and one door. 0.5 — passes, but a second caller exists. 0.0 — the command fails.

## Regression check

All tests of slice 19 still pass. `cd priority-dev && npm test --workspaces` and `uv run --project priority-dev pytest priority-dev/tests -q` pass. `evaluate` tests of slice 18 pass unchanged, and no file of `priority-dev/core` changes.

## Out of scope

- The child hook, the advisor, the notifiers, and the attention item: slice 19.
- The code of `evaluate` and the policy file: slice 18 (E9).
- The route probe and its record: slice 17 (E8).
- A deploy to Cloudflare, a live `PiHarness` run, and a real notification channel.
- Any signing key, HMAC, or tmux send from `components.md` (a later design).
