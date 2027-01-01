# Rubric: Slice 7 — One description starts a team lead

Feature: ensemble-shapes
Epic: ensemble-shapes/S3
Slice goal: The orchestrator gives role, task, models, work folder, and access in one call. The old arguments still work. An unknown field is refused by name.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Unified launch description and backward compatibility [CRITICAL]
**Must be true:** `start_team_lead` accepts `{ role, task, models?, workspace?, sharedWith?, access?, repo? }` and still accepts legacy `{ task, name?, repo? }`. The host stores `role`, `workspace`, `access`, and ordered `models` on the team lead record, using the first valid model to start and keeping the rest as lead fallbacks.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- launch_spec start_team_lead_tool`.
- Verify both unified and legacy call shapes start a team lead and populate `TeamLeadRecord`.
**Scoring:**
- 1.0 — both schemas work, ordered `models` feed start and fallbacks, and record fields persist
- 0.5 — unified schema works, but legacy `{ task, name, repo }` compatibility or fallback order lacks a test
- 0.0 — legacy calls break, or new launch fields are ignored

### C2 — Closed schema refuses unknown fields by name [CRITICAL]
**Must be true:** Passing any unknown field or invalid value type (for example `priorityMode`, bad `workspace`, or bad `access`) fails validation before starting any process or opening any attention item, and the refusal names the offending field.
**Evidence to check:**
- Run `goal_delivery/launch_spec.test.ts` with unknown keys and invalid enum values.
- Confirm zero processes start and the tool returns `failure:` naming the unknown key.
**Scoring:**
- 1.0 — every unknown field and invalid value is refused by name with zero side effects
- 0.5 — refused, but error omits the field name
- 0.0 — unknown fields are silently ignored or start a process

### C3 — `access: "read"` and `models` validation
**Must be true:** Invalid or unlisted `models` are refused cleanly before creating job folders, and `access` defaults to `"read-write"` while accepting `"read"`.
**Evidence to check:**
- Run `launch_spec.test.ts` and `start_team_lead_tool.test.ts` with an unlisted model and with `access: "read"`.
**Scoring:**
- 1.0 — bad models fail cleanly before launch and `access` persists accurately
- 0.5 — works in happy path, missing bad-model preflight test
- 0.0 — unlisted model throws after folder creation or ignores `access`

## Regression check

- All existing `start_team_lead` and `repo_start` tests pass unchanged.
- `priority-dev/agents/orchestrator.md` prompt test (`orchestrator_prompt.test.ts`) passes.

## Out of scope — do not penalise

- Shared workspace folder mounting and no-token enforcement (slice 14)
- Shape YAML file loading (slice 9)
