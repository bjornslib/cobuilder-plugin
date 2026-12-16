# Rubric: Slice 24 — Secrets by name

Feature: priority-dev-vision
Epic: priority-dev-vision/E8
Slice goal: A goal or steer names a vault secret as `secret:NAME`, and the team lead starts with only the named secrets and the model key in its environment. The host redacts every vault and key value from the text that reaches the orchestrator model, the web page, Telegram, and the conversation view. A live run shows a team lead use a vault secret whose value appears nowhere the host shows or stores
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The team lead gets only what is named [CRITICAL]
**Must be true:** `start_team_lead` with a task that names `secret:A` starts the team lead through `teamLeadArgv`: its environment holds A and the model key, and no other value of the `.env` or the vault. A name that the vault does not hold fails the start, and the result names the missing name, never a value. A task with no name gives the model key only.
**Evidence to check:**
- Tests with a fake process port: the argv and the script, a missing name, and no name. The script reads values on the machine of the team lead; no value is in the argv.
**Scoring:**
- 1.0 — all three cases tested, and no value in the argv
- 0.5 — the named case only
- 0.0 — not tested

### C2 — Values never show [CRITICAL]
**Must be true:** A vault value, or a key value that the host holds, that a team lead prints shows as `[secret:NAME]` (or `[secret]`) in the stop text that the orchestrator model gets, in a transcript read or inspection result, on the web page state, and in a Telegram message. A value shorter than 8 characters is not redacted, and the tests say so.
**Evidence to check:**
- Tests with a scripted model and a fake route: the model's prompt, `/api/state`, the fake Telegram port, and the store bytes hold no value.
**Scoring:**
- 1.0 — the four surfaces and the store are tested
- 0.5 — two or three surfaces
- 0.0 — fewer

### C3 — A live team lead uses a vault secret
**Must be true:** A live run on the web page host: the engineer puts a secret in the vault on Lightning, gives a goal that names it, and the team lead uses it (for example, it prints a hash of it or calls a service with it). The value appears in no page state, Telegram message, store row, host log, or orchestrator prompt. The evidence quotes a grep -c of the value over each.
**Evidence to check:**
- The live evidence file of this slice.
**Scoring:**
- 1.0 — the run used the secret, and every scan is 0
- 0.5 — the run used it, but a scan is missing
- 0.0 — no live run, or a value found

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/secret_sharing/ (new), the team-lead start in priority-dev/hosts/durable/stop_delivery/rpc_team_lead_route.ts and goal_delivery/, the redaction wiring in team_lead_oversight/, engineer_channels/ and telegram_delivery/, and the evidence file of this slice.

## Out of scope — do not penalise

- The conversation view routes (slice 25), apart from passing the redactor to them.
- A secret that the team lead writes into a file of its workspace.
