# Rubric: Slice 20 — A YAML file describes a swarm

Feature: ensemble-shapes
Epic: ensemble-shapes/S6
Slice goal: One file names several ensembles, and the chief starts it by name.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Swarm YAML lists multiple ensembles and refuses secrets, repos, steps, and unknown keys [CRITICAL]
**Must be true:** `parseSwarmYaml` parses `swarm`, `use_when`, `ensembles` (each referencing a shape and optional role/combine overrides), and optional `combine_across`. Any file naming `repo`, `repos`, `secret`, `secrets`, `steps`, `Check:`, or unknown fields is refused with field name and line number, quoting zero values.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- swarm_file`.
- Verify refusal for `repo:`, `secrets:`, `steps:`, `Check:`, empty `ensembles`, and unknown keys.
**Scoring:**
- 1.0 — closed schema parses multi-ensemble swarms and rejects all forbidden/unknown keys with line and field
- 0.5 — parses valid swarms, one forbidden key or nested validation lacks coverage
- 0.0 — swarm YAML can inject a repo, secret, or arbitrary step

### C2 — Chief lists and starts a swarm by name [CRITICAL]
**Must be true:** The chief can list available swarm files and start one by name, launching each named ensemble through the authorization gate of slice 19 (direct start when approved and within budget, otherwise start card).
**Evidence to check:**
- Run `swarm_file.test.ts` and chief tool tests starting a two-ensemble swarm by name inside an approved goal and in an unapproved goal.
**Scoring:**
- 1.0 — listing and launching by name start every ensemble inside the swarm and respect slice 19 approval rules
- 0.5 — starts ensembles, but unapproved-goal card fallback is untested for swarms
- 0.0 — chief cannot start a swarm by name or bypasses slice 19 approval checks

## Regression check

- Existing `shape_file.test.ts` and `chief_goal_start.test.ts` pass.
- `boundary.yaml` records `swarm_file.ts`.

## Out of scope — do not penalise

- Live cross-ensemble messaging and code merge (slice 21)
- Custom workflow step DAGs (explicitly rejected by ADR-0067)
