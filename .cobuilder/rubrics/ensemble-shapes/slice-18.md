# Rubric: Slice 18 — Specialists agree on one answer

Feature: ensemble-shapes
Epic: ensemble-shapes/S5
Slice goal: Team leads with set roles talk on the board, and the orchestrator gives you one answer.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Specialists launch with set roles and collaborate on the board [CRITICAL]
**Must be true:** The `specialists` shape starts team leads with distinct named roles and role-specific tasks. The specialists post and exchange findings on the board (`board` / `board_post`) and see each other's messages in their board family.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- specialists`.
- Inspect `team_file/builtin_shapes/specialists.yaml` and board transcript entries in the test showing cross-specialist messages.
**Scoring:**
- 1.0 — distinct role leads start, post to the shared board family, and read each other's posts
- 0.5 — leads start with roles, but multi-lead board exchange lacks assertion
- 0.0 — specialists cannot communicate on the board or run without distinct roles

### C2 — Orchestrator synthesizes one concise answer for the engineer [CRITICAL]
**Must be true:** After specialists converge on the board, the orchestrator sends one unified answer to the engineer summarizing the agreed conclusion rather than forwarding raw contradictory fragments.
**Evidence to check:**
- Verify in `specialists.test.ts` that the orchestrator's final `orchestrator-to-engineer` output delivers one synthesized answer referencing the specialist findings.
**Scoring:**
- 1.0 — orchestrator synthesizes one clear answer from the specialist board discussion
- 0.5 — answer returns, but ignores one specialist's board input
- 0.0 — orchestrator forwards raw specialist stops piecemeal or never finishes

## Regression check

- All existing `team_lead_board/` and `board_wake/` tests pass.

## Out of scope — do not penalise

- Multi-ensemble swarm coordination (epic S6)
- Code merging across specialists (slice 17)
