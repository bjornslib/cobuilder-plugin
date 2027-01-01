# Rubric: Slice 9 — A YAML file describes a shape

Feature: ensemble-shapes
Epic: ensemble-shapes/S3
Slice goal: The orchestrator lists the shape files and starts one by name, with its own changes. A file that names a secret or a repo is refused.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Shape YAML files forbid repos, secrets, steps, and unknown fields [CRITICAL]
**Must be true:** `parseShapeYaml` accepts only `shape`, `use_when`, `roles`, optional `combine`, and optional `limits`. Any file naming `repo`, `repos`, `secret`, `secrets`, `steps`, `Check:`, or unknown fields is refused with field name and line number, never quoting secret-like values.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- shape_file`.
- Verify refusal for `repo:`, `secrets:`, `steps:`, `Check:`, duplicate keys, multi-document YAML, and unknown role fields.
**Scoring:**
- 1.0 — every forbidden key and unknown field is refused with line and field name, quoting zero values
- 0.5 — `repo` and `secrets` refused, but `steps` or unknown role subfields lack coverage
- 0.0 — a shape YAML containing `repo` or `secrets` loads or grants access

### C2 — Orchestrator lists shapes and launches one with overrides [CRITICAL]
**Must be true:** The orchestrator can list available shape files (`name`, `shape`, `use_when`) and start a shape by name while supplying goal, tasks, and optional overrides (`models`, `workspace`, `access`) mapped through the unified launch path of slice 7.
**Evidence to check:**
- Run `team_lead_oversight/oversight_host_shapes.test.ts`.
- Verify role counts, model lists, workspace modes, and overrides start the expected leads.
**Scoring:**
- 1.0 — listing and overridden launches start the right roles through the slice 7 launch path
- 0.5 — launch works, but overrides or role count > 1 lacks a test
- 0.0 — orchestrator cannot list or start a shape by name

### C3 — Role and limit defaults validate cleanly
**Must be true:** `count` must be a positive integer, `workspace` must be a valid `WorkspaceMode`, `access` must be `"read-write"` or `"read"`, and `limits.review_rounds` must be a positive integer when present.
**Evidence to check:**
- Inspect `team_file/shape_file.ts` and invalid-field test cases in `shape_file.test.ts`.
**Scoring:**
- 1.0 — all field validations pass tests
- 0.5 — one validation edge is untested
- 0.0 — invalid counts or workspace modes reach `start_team_lead`

## Regression check

- Existing `team_file/` tests (`team_file.test.ts`, `team_card.test.ts`) pass unchanged.
- `boundary.yaml` records `shape_file.ts`.

## Out of scope — do not penalise

- Swarm YAML files with multiple ensembles (slice 20)
- Built-in shape live runs (slices 16 to 18)
