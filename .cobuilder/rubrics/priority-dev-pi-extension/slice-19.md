# Rubric: Slice 19 — The orchestrator notifies

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E10
Slice goal: A child's stop sends `child.reading`. The advisor proposes an action, `evaluate` decides, and an ASK or DENY opens an attention item that a notifier sends to the engineer
Test command: `cd priority-dev && npm test --workspace orchestrator`

## Criteria

### C1 — A child's stop sends one `child.reading` [CRITICAL]
**Must be true:** one stop gives one `child.reading` message with `childId`, `sessionId`, `leafId`, the `reading`, and a `readingHash` that equals the hash of that Reading. A question gives one `child.question` with `taskId`, `signalKey`, `questions`, and `readingHash`. The same Reading always gives the same hash.
**Evidence to check:** `tests/child_hook.test.ts` with a fake link. Read the assertions on the sent message and on the hash.
**Scoring:** 1.0 — both messages and the hash are tested. 0.5 — `child.reading` only. 0.0 — no test on the message shape.

### C2 — The advisor proposes, and a failure becomes `ask_human` [CRITICAL]
**Must be true:** the advisor returns an Action for a Reading from its model port. A thrown error or a malformed answer gives an `ask_human` Action with `author: 'orchestrator'`. The advisor imports no send function and holds no harness port.
**Evidence to check:** `tests/advisor.test.ts`, and `grep -n "harness\|submit\|signal" priority-dev/orchestrator/advisor.ts` finds none.
**Scoring:** 1.0 — all three tested or proven by grep. 0.5 — the proposal is tested, but not the failure. 0.0 — no advisor test.

### C3 — `evaluate` decides, and ASK or DENY opens one attention item [CRITICAL]
**Must be true:** the object calls `evaluate` from `core/policy_execution` (it does not re-implement the rules). An ASK or a DENY opens one attention item with the verdict, `rule_id`, `action_hash`, and `readingHash`, and sends it through the channel once. A second decision with the same `action_hash` sends no second item. An ASK or a DENY makes zero calls to `submit` and `signal`.
**Evidence to check:** `tests/notifiers.test.ts` and `tests/orchestrator_object.test.ts`. `grep -n "from '.*core/policy_execution" priority-dev/orchestrator/*.ts` shows the import. A fake harness counts its calls.
**Scoring:** 1.0 — all four tested. 0.5 — the item is tested, but not the dedupe or the zero-send check. 0.0 — no test of the item.

### C4 — The newest Reading is the state
**Must be true:** each `child.reading` replaces the stored newest Reading of its child, and the `State` passed to `evaluate` holds that Reading and its hash. The notification level follows `schemas.md` section 7 (class 0 gives N0, class 1 gives N1, class 2 and 3 give N2).
**Evidence to check:** `tests/orchestrator_object.test.ts` and `tests/notifiers.test.ts`.
**Scoring:** 1.0 — both tested. 0.5 — one. 0.0 — neither.

### C5 — The tests run locally with a fake harness
**Must be true:** `cd priority-dev && npm test --workspace orchestrator` passes. It uses no network, no model, no Cloudflare runtime, and no file under `priority-dev/.env`. The `orchestrator` workspace is in `priority-dev/package.json`, and the boundary record of `priority-dev` lists the `orchestrator` module.
**Evidence to check:** run the command. `grep -n orchestrator priority-dev/package.json docs/architecture/contexts/priority-dev/boundary.yaml`.
**Scoring:** 1.0 — the command passes and both entries exist. 0.5 — the command passes, but one entry is missing. 0.0 — the command fails or needs the network.

## Regression check

`cd priority-dev && npm test --workspaces` passes with the same tests as before plus the new orchestrator tests. `uv run --project priority-dev pytest priority-dev/tests -q` and `claude plugin test priority-dev/hosts/claude-code` still pass. No file of `priority-dev/core` or `priority-dev/hosts` changes, apart from the `package.json` workspace list.

## Out of scope

- The authorization record, the second `evaluate`, and any send with `submit`, `steer`, or `signal`: slice 20.
- The code of `evaluate` and the policy file: slice 18 (E9).
- The route probe and its record: slice 17 (E8).
- A real notification channel (Web Push, Slack, email) and a deploy to Cloudflare.
- Any change to the Pi package or the Claude Code plugin: slices 10 to 16.
