# Rubric: Slice 12 — A restarted team lead keeps its model

Feature: openrig-borrowings
Epic: openrig-borrowings/E3
Slice goal: After a host restart or a studio stop, a team lead starts on the model that it started with. A model that the list no longer holds starts nothing and says why.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — A restart uses the saved model
**Must be true:** A team lead starts on model A. The host model then changes to B, and the host is killed. The restarted team lead runs on A, also with a model flag in `--pi-arg`.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- rpc_team_lead_route_model model_check`
- The test kills a real child host with `SIGKILL` and opens the same store.
- Read the model flags of the restart command.
**Scoring:**
- 1.0 — A is used, and no other model flag is in the command
- 0.5 — proven with no host kill
- 0.0 — the restart uses B

### C2 — The session file never chooses the model [CRITICAL]
**Must be true:** The team lead writes model C into its session file. The restart still uses A.
**Evidence to check:**
- Run a test that rewrites the session file with model C before the restart.
**Scoring:**
- 1.0 — A is used, tested
- 0.5 — the code cannot read it, but no test tries
- 0.0 — C is used

### C3 — An unlisted model starts nothing [CRITICAL]
**Must be true:** The list must hold the exact provider and id. A longer id with the same start does not match. A failed list command also starts nothing. The reply names the model and the cause.
**Evidence to check:**
- Run the `model_check` tests. Count the started processes.
**Scoring:**
- 1.0 — all three cases start nothing and say why
- 0.5 — the near match or the failed list is not tried
- 0.0 — a process starts

### C4 — A record with no model takes the host model and says so
**Must be true:** A record saved before this slice starts on the model of the host. The host states that it did.
**Evidence to check:**
- Run the test for a seeded record with no model.
**Scoring:**
- 1.0 — starts and says so
- 0.5 — starts with no statement
- 0.0 — the start fails

### C5 — The model facts of Pi stay in the adapter
**Must be true:** The scripted adapter passes the contract test for `modelOf`, `modelListArgs`, and `modelListed`.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- harness_contract no_harness_facts`
**Scoring:**
- 1.0 — both pass with the new members
- 0.5 — the contract test skips the new members
- 0.0 — a Pi fact is outside `coding_harness/pi/`

## Regression check

- All tests that passed before this slice still pass, also the model setting tests.
- Files outside this scope stay unchanged, apart from tests and test support: `stop_delivery/`, `coding_harness/`, `model_settings/host_models.ts`, `team_lead_registry/`, `team_lead_oversight/oversight_host.ts`.

## Out of scope — do not penalise

- The config file and the Settings tab (slice 17)
- A start on a steer (slice 13)
- The sub agent model (slice 19)
- The live proof on the studio (slice 16)
