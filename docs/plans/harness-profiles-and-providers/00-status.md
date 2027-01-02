# Status: harness-profiles-and-providers

These gates cover epics H1 to H3 of `harness-profiles-and-providers` (Layer A:
saved reproducible harness profiles, and Layer B: unified four-provider auth
across OpenRouter, GitHub Copilot, Anthropic 1P, and AWS Bedrock).

- Gate 1 — Product: pending
- Gate 2 — Architecture: pending
- Gate 2b — Interaction design: n/a (no UI) — Screens: "none"
- Gate 3 — Program Design: pending
- Gate 4 — Slice plan, epic designs, and rubrics: pending
  - 4a Slice plan: pending
  - 4b Epic technical solution designs: pending
  - 4c Blind rubrics: pending

Design mode: harness-profiles-and-providers
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

- [ ] Slice 1 — Profile manifest, zero-secret template, and gitignore guard   score: —   note: —
- [ ] Slice 2 — Deterministic profile hydration on host and studio   score: —   note: —
- [ ] Slice 3 — Harness profile adapter port for Pi, OMP, and Claude Code   score: —   note: —
- [x] Slice 4 — Single provider registry replacing five hardcoded files and two key gaps   score: 1 on attempt 1   note: Attempt 1 1.00 PASS
- [ ] Slice 5 — OpenRouter cross-harness key piping and Claude Code env mapping   score: —   note: —
- [ ] Slice 6 — GitHub Copilot OAuth device flow and sealed auth injection   score: —   note: —
- [x] Slice 7 — Anthropic 1P Pro/Max via pi-claude-subscription in bwrap   score: 1 on attempt 2   note: Attempt 1 0.67 FAIL; Attempt 2 1.00 PASS
- [ ] Slice 8 — Anthropic 3P AWS Bedrock with bearer token and AWS profile SSO   score: —   note: —
- [ ] Slice 9 — Host-side AWS SSO credential export, expiry detection, and device-code re-auth   score: —   note: —
- [ ] Slice 10 — End-to-end four-provider matrix check, config validation, and OMP/Claude Code parity   score: —   note: —

## Escalated

## Notes for a fresh session

- Grounded on the `openrig-borrowings` worktree (`ADR-0058`, `ADR-0060`,
  `ADR-0062`, and `ADR-0068`).
- Five files currently hardcode `openrouter`, `nvidia`, and `ollama`:
  `orchestrator_model.ts`, `host_models.ts`, `team_lead_launch.sh`,
  `priority-board.ts`, and `stop_reader_launch.ts`.
- Two minor drift bugs are explicitly in scope for Slice 4:
  `tools/machines/lightning_studio/host.sh:36` omits `OLLAMA_API_KEY`, and
  `secret_sharing/secret_redaction.ts:13` omits `NVIDIA_API_KEY`.
- Rubrics sit in `.cobuilder/rubrics/harness-profiles-and-providers/`.
