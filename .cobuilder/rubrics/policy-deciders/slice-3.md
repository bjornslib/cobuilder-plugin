# Rubric: Slice 3 — A rule asks a decider

Feature: policy-deciders
Epic: policy-deciders/E2
Slice goal: A file rule with `"verdict": "DECIDE"` and a `decider` loads and validates. `evaluate` stays pure and sync and returns ASK with a `decider` field. The Pi and Claude Code copies of the core behave as before
Test command: `cd priority-dev && npm test --workspace core && npm test --workspace hosts/durable && npm test --workspace hosts/pi && npm test --workspace hosts/claude-code`

## Criteria

### C1 — evaluate stays pure and sync and returns ASK plus the field [CRITICAL]
**Must be true:** For a winning DECIDE rule, `evaluate` returns the verdict ASK, the rule id, and the `decider` object of the rule. `evaluate` is a plain function: it returns no promise, and the files of `core/policy_execution` import no network, `fetch`, `http`, or `process.env`.
**Evidence to check:**
- Run the core tests. Read the DECIDE table. Run `grep -rn "fetch\|node:http\|process.env\|async\|await" priority-dev/core/policy_execution` over the non-test files and read each hit.
**Scoring:**
- 1.0 — ASK with the field, tested, and no async or network code in the core
- 0.5 — the field is right, but a hit in the core needs explanation
- 0.0 — `evaluate` returns a promise, or any verdict other than ASK for a DECIDE rule

### C2 — The order and the guards hold, and ignoring the field is safe [CRITICAL]
**Must be true:** The order for one action is DENY, ASK, DECIDE, ALLOW. A DENY rule and an ASK rule win before a DECIDE rule. A DECIDE rule wins over an ALLOW rule. Unless the rule has `"scope": "steer"`, a guard that gives ASK leaves the decision with the guard id and no `decider` field. A caller that ignores the `decider` field gets the verdict ASK.
**Evidence to check:**
- Read the tables of `evaluate.test.ts` for each pair of verdicts and for each guard.
**Scoring:**
- 1.0 — each pair, each guard, and the ignore case tested
- 0.5 — the order tested, the guards not
- 0.0 — a DECIDE rule can give ALLOW from `evaluate`

### C3 — The file validates and the hash covers the decider [CRITICAL]
**Must be true:** `parsePolicyFile` accepts a valid DECIDE rule. It rejects, with the rule id in the error: DECIDE with no decider, a decider on another verdict, a URL that is not `http` or `https`, a `timeout_ms` outside 1 to 10000, an `allow_at` outside (0, 1], a `deny_at` at or above `allow_at`, and an `auth_env` that is not an env var name. The policy hash changes when any decider field changes.
**Evidence to check:**
- Read `policy_file.test.ts` and the hash test.
**Scoring:**
- 1.0 — each rejection and the hash tested
- 0.5 — most rejections, or no hash test
- 0.0 — an invalid decider loads

### C4 — The Pi and Claude Code hosts do not change [CRITICAL]
**Must be true:** `npm run sync-core` ran, and `vendored_copy.test.ts` passes. The Pi and Claude Code suites pass, and no existing assertion of any test changed. For a file with no decider, `evaluate` gives the same decisions as before, hashes included.
**Evidence to check:**
- Run the three suites. `git diff <slice-base> -- '*.test.ts'` shows only added tests. Read the test that compares the decisions of the old and the new code for the shipped policy file.
**Scoring:**
- 1.0 — all pass, no changed assertion, and the same-decision test
- 0.5 — all pass, but no same-decision test
- 0.0 — an existing assertion changed, or a suite fails

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/core/policy_execution/, the copies in priority-dev/hosts/pi/core/ and priority-dev/hosts/claude-code/core/ that `sync-core` writes, the steer gate and the host code that must adapt to the new `Rule` type, and the evidence file of this slice.

## Out of scope — do not penalise

- The HTTP call: slice 4
- A reference decider: E3
