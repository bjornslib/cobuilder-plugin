# Rubric: Slice 10 — One repo approval counts for the goal

Feature: ensemble-shapes
Epic: ensemble-shapes/S3
Slice goal: A second team lead of the goal gets the repo with no press. A secret still needs its own approval, and another goal gets nothing.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Approved repo carries over to subsequent leads of the same goal [CRITICAL]
**Must be true:** Once a repo is approved for a goal (via starting engineer message or Allow press on a grant item), a second `start_team_lead` call in that same goal starts with the repo clone and its `repo_access` mapped secrets without opening another grant item.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- goal_repo_grant engineer_grant`.
- Verify both initial-message approval and Allow-press approval grant the repo to a second lead in the same goal, and survive a host restart via `priority.goal_repo_grants`.
**Scoring:**
- 1.0 — second lead starts immediately with repo and mapped secrets, surviving host restart
- 0.5 — works in memory, but lost on host restart or only tested for message grant (not Allow press)
- 0.0 — second lead still blocks on a grant item, or fails to receive the repo

### C2 — Standalone secrets still require per-lead approval, and other goals get nothing [CRITICAL]
**Must be true:** A `secret:NAME` not mapped via `repo_access` still opens a grant item for the second team lead unless the current engineer message names it. A different goal never inherits any repo approval from the first goal.
**Evidence to check:**
- Test a second lead in the same goal requesting an unmapped `secret:EXTRA_KEY` (must require approval) and a lead in a second goal requesting the first goal's repo (must require approval).
- Verify `repos` allow-list (`openrig-borrowings` slice 18) still blocks unlisted repos even within the same goal.
**Scoring:**
- 1.0 — secrets stay per-lead, separate goals stay isolated, and `repos` allow-list still enforces
- 0.5 — secret isolation works, but cross-goal isolation or allow-list interaction lacks a test
- 0.0 — secrets auto-grant to a second lead, or a second goal inherits a repo without approval

### C3 — Read-only repo leads respect goal approval without granting write tokens
**Must be true:** When a goal has an approved repo and launches a lead with `access: "read"`, no grant item is opened and `repo_access` write secrets are not unnecessarily injected when read-only.
**Evidence to check:**
- Inspect `goal_delivery/repo_start.ts` and `goal_repo_grant.test.ts`.
**Scoring:**
- 1.0 — read-only lead in an approved goal starts without a grant prompt
- 0.5 — starts without prompt, token omission deferred to slice 14
- 0.0 — read-only lead fails or asks for a second repo approval

## Regression check

- Existing `openrig-borrowings` grant tests (`engineer_grant.test.ts`, `held_start.test.ts`, `closed_grant.test.ts`) pass.
- `boundary.yaml` records `goal_repo_grant.ts`.

## Out of scope — do not penalise

- Full `access: "read"` token removal and fixed-commit clone mechanics (slice 14)
- Co-orchestrator goal separation (`chief-orchestrator` C1 and slice 19)
