# Slices: policy-deciders

Gate 4a for the three epics E1 to E3. The order of the table is the build
order. Slice numbers run across the program. E1 needs slice 13 of
`priority-dev-vision`, which builds the rule `orchestrator-reply` and the
steer scope of the policy file. Slice 2 also needs the web page of slice 16 of
`priority-dev-vision`, which is done.

Tracker: the beads tracker holds these slices (seeded 2026-12-15).

Test commands:

- Durable host adapter: `cd priority-dev && npm test --workspace hosts/durable`
- Core: `cd priority-dev && npm test --workspace core`
- Pi and Claude Code hosts: `cd priority-dev && npm test --workspace hosts/pi`, and the Claude Code command in the `test_command` of slice 13 of `priority-dev-vision`. The core workspace holds `vendored_copy.test.ts`, which fails on any difference between the core and a copy
- Reference decider: `cd priority-dev && npm test --workspace probes/reference_decider`

Rubrics path: `.cobuilder/rubrics/policy-deciders/`.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`policy-deciders/E1` — Answer switch.** One button turns orchestrator answers on and off through the policy file. | | | | |
| 1 | `policy-deciders/E1` | **The policy file is the control** | `web_page_host.ts --policy <file>` copies the core policy file once to a missing path and never rewrites the core file. A host test edits the file by hand: with `orchestrator-reply` at ASK, the next orchestrator reply opens an attention item, and at ALLOW it reaches the team lead under that rule, with no restart. A file that does not load gives ASK for each reply, and `GET /api/state` shows `answerSwitch` as `on`, `off`, `custom`, or `error` | 1 (attempt 1) | done |
| 2 | `policy-deciders/E1` | **The switch on the page** | The page has the switch "Orchestrator answers for me". `POST /api/policy` with the page token sets the verdict of `orchestrator-reply` to ALLOW or ASK, writes by rename, and appends one log line with the time and the author `engineer`. A live run shows an orchestrator reply reach the team lead with the switch on, and open an attention item with the switch off | 1 (attempt 1) | done |
| | **`policy-deciders/E2` — HTTP decider rule.** A file rule can ask an HTTP decider for ALLOW, ASK, or DENY. | | | | |
| 3 | `policy-deciders/E2` | **A rule asks a decider** | A file rule with `"verdict": "DECIDE"` and a `decider` loads and validates. `evaluate` stays pure and sync, and it returns ASK with a `decider` field. A DENY rule and an ASK rule win before the decider rule, and the two ADR-0053 guards run first. The policy hash covers the decider. `sync-core` runs, and the Pi and Claude Code tests pass with no assertion changed | 1 (attempt 1) | done |
| 4 | `policy-deciders/E2` | **The gate asks the decider** | The steer tool calls the decider for a `decider` field with a fake decider. ALLOW sends the steer. DENY opens an attention item with the verdict DENY. A timeout, a network error, a non-2xx reply, bad JSON, an unknown verdict, and an unset `auth_env` variable each give ASK and send nothing. The authorization record and the attention item name the decider, its answer, and its latency. No key appears in a record | 1 (attempt 1) | done |
| | **`policy-deciders/E3` — Reference decider.** A small local service answers the decider contract with a fast JSON model call. | | | | |
| 5 | `policy-deciders/E3` | **A reference decider** | `probes/reference_decider/decider_server.ts` serves `POST /decide` over `node:http`, asks a model for a JSON-only reply, and answers the decider contract. A contract test runs the decider call of slice 4 against it with a stub model. A reply that is not JSON gives ASK | 1 (attempt 2) | done |
| 6 | `policy-deciders/E3` | **The decider decides a live steer** | `decider-record.md` shows a live run on the web page host with the reference decider and an Ollama Cloud model: one steer allowed and one steer denied by the decider, each with its authorization record or attention item, the answer, and the latency. The record states the model, the timeout, and the latency that it measured | 1 (attempt 2) | done |
