# Epic Technical Solution Design: E1 — Answer switch

Feature: policy-deciders
Epic ID: policy-deciders/E1

## Scope and Intent

The engineer turns orchestrator answers on and off with one switch on the web
page. The switch edits the verdict of the rule `orchestrator-reply` in the
policy file that the host reads. The host reads that file again when its mtime
changes, so a hand edit and the switch give the same result.

## Files Touched

- `priority-dev/hosts/durable/policy_source/`
  - `policy_source.ts`
  - `policy_source.test.ts`
  - `answer_switch.ts`
  - `answer_switch.test.ts`
  - `policy_change_log.ts`
  - `policy_change_log.test.ts`
- `priority-dev/hosts/durable/steer_gate/steer_gate.ts` (third argument: the policy)
- `priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts` (option `policy`)
- `priority-dev/hosts/durable/engineer_channels/`
  - `web_gateway.ts` and `web_gateway.test.ts`
  - `web_page_state.ts`
  - `web_page_host.ts` and `web_page_host.test.ts`
  - `web_page/` (the switch)

## Types & Signatures

See `03-program-design.md`, Types & signatures. Rules for the file:

- The host option is `--policy <file>`. With no option, the host uses `<store file>.policy.json`, and copies the core file to it once. The core file is never written.
- `current()` stats the file at each call. It reads the file again when the mtime or the size changed. A read that fails to parse or validate gives `buildPolicy({ version: 1, rules: [] })` and `answerSwitch: "error"`. The host logs the reason once for each change of the file.
- `setAnswers(true)` sets `verdict` to `ALLOW`, and `setAnswers(false)` sets it to `ASK`, on the rule with id `orchestrator-reply`. It keeps the other fields and rules. It writes `<file>.tmp` and renames it over the file. It appends `PolicyChange` to `<file>.changes.jsonl` after the rename.
- Added on 2026-12-16 with slice 3: when the rule `orchestrator-reply` holds a `decider`, `setAnswers(true)` sets `DECIDE`, and `setAnswers(false)` sets `ASK` and keeps the decider. A decider on an ASK rule loads unused, so the switch can turn the decider on again. A decider on an ALLOW or DENY rule is still invalid.
- `answerSwitch` is `on` for ALLOW or DECIDE, `off` for ASK, `custom` for another verdict or no rule, and `error` when the file did not load.

## Slice Decomposition

1. Slice 1, The policy file is the control. Needs slice 13 of `priority-dev-vision`.
2. Slice 2, The switch on the page. Needs slice 1, and slice 16 of `priority-dev-vision` (done).

## Test Plan

- Slice 1: a host test with a scripted orchestrator model. With the file at ASK, a reply opens one attention item. After a hand edit to ALLOW (no restart), the next reply is sent under `orchestrator-reply`. A broken file gives ASK for each reply. A missing `--policy` file is created from the core file, and the core file keeps its bytes.
- Slice 2: gateway tests (token, body, `409`, change log line, rename). A page test with the browser tools. A live run on the web page: switch on, a reply reaches the team lead. Switch off, the same kind of reply opens an item.

## Risks & Open Questions

- The rule `orchestrator-reply` and the steer scope come from slice 13 of `priority-dev-vision`, which is in flight.
- A person and the host both write the file. The rename keeps a reader from a half-written file, but a hand edit that the editor writes in place can still be read half written. The host then reads an `error` and ASKs, and it reads again at the next decision.
- The file loses any comment when the switch rewrites it. The file is JSON and holds none.
- Open: the engineer may want the switch to cover `continue`. The first build covers `reply`.
