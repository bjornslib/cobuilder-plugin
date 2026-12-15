# Rubric: Slice 5 — A reference decider

Feature: policy-deciders
Epic: policy-deciders/E3
Slice goal: `probes/reference_decider` serves `POST /decide` over `node:http`, asks a model for a JSON-only reply, and answers the decider contract. A contract test runs the decider call of slice 4 against it
Test command: `cd priority-dev && npm test --workspace probes/reference_decider && npm test --workspace hosts/durable`

## Criteria

### C1 — The service answers the contract [CRITICAL]
**Must be true:** `POST /decide` with a `DeciderRequest` returns `{ "verdict": "ALLOW" | "ASK" | "DENY" }` from the model reply. The contract test runs `askDecider` of `hosts/durable/decider_call` against the running service with a stub model, and gets the outcome that the stub model asked for, for each of the three verdicts.
**Evidence to check:**
- Read and run `decider_server.test.ts`. Check that the test calls `askDecider` and not a hand-written fetch.
**Scoring:**
- 1.0 — three verdicts through `askDecider`
- 0.5 — the server tested with a hand-written request
- 0.0 — no contract test

### C2 — The service fails closed [CRITICAL]
**Must be true:** A model reply that is not JSON, has an unknown verdict, or fails to arrive gives `{ "verdict": "ASK" }`. A request body that is not a `DeciderRequest` gets `400`. The service never answers ALLOW because of a failure.
**Evidence to check:**
- Read the tests for a garbage reply, a model error, and a bad body.
**Scoring:**
- 1.0 — all three tested
- 0.5 — the garbage reply only
- 0.0 — any failure gives ALLOW

### C3 — The service is local and keyed on request [CRITICAL]
**Must be true:** The service listens on `127.0.0.1` unless an option says otherwise. When `authEnv` names a set variable, a request with no matching Bearer key gets `401`. `GET /health` answers `{ "ok": true }`. The model key comes from `OLLAMA_API_KEY` and appears in no file or log line.
**Evidence to check:**
- Read the tests for the bind address, the `401`, and `/health`. Search the log output of a test run for the key.
**Scoring:**
- 1.0 — all tested, and no key found
- 0.5 — the bind and `/health` only
- 0.0 — the service listens on all interfaces by default, or a key is logged

### C4 — The run is documented
**Must be true:** `run.md` gives the command to start the service, the `--model` option, the env vars, and a rule that points at it. `decider_prompt.md` holds the prompt, and the prompt asks for JSON only.
**Evidence to check:**
- Read `run.md` and `decider_prompt.md`. Follow `run.md` for the health check.
**Scoring:**
- 1.0 — the steps work as written
- 0.5 — a step is missing
- 0.0 — no `run.md`

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/probes/reference_decider/, the workspace line in priority-dev/package.json, and the evidence file of this slice.

## Out of scope — do not penalise

- The live run record: slice 6
- The quality of the model verdicts
