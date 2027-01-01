# Rubric: Slice 10 — Dynamic `section(...)` prompts and `wrapTool(...)` tool composition

Feature: durable-native-leverage
Epic: durable-native-leverage/D4
Slice goal: `oversight_host.ts` composes reply rules via dynamic `section(...)` recorded in Durable's transcript, `read_only_board.ts` and `oversight_tools.ts` wrap tools via `wrapTool(...)`, and team leads remain behind `CodingHarnessAdapter`.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — `oversight_host.ts` uses dynamic `section(...)` instead of `.replace()` splice [CRITICAL]
**Must be true:** `team_lead_oversight/oversight_host.ts` removes the manual `.replace("<!-- reply rules -->", ...)` string splice and registers a dynamic `section("priority.reply_rules", ...)` extension recorded in the run transcript for exact replay and fork fidelity.
**Evidence to check:**
- Inspect `oversight_host.ts` to verify `.replace("<!-- reply rules -->"` is absent and `section(` is used.
- Run `team_lead_oversight/prompt_section.test.ts` verifying the rendered section is stored in transcript entries and replayed faithfully on fork or restart.
**Scoring:**
- 1.0 — `section(...)` replaces the string splice and transcript replay test passes
- 0.5 — `section(...)` is used, but transcript replay on rule change or fork is untested
- 0.0 — manual `.replace(...)` splice remains or prompt fails to render

### C2 — `read_only_board.ts` and `oversight_tools.ts` use `wrapTool(...)` [CRITICAL]
**Must be true:** `orchestrator_board/read_only_board.ts` and `team_lead_oversight/oversight_tools.ts` (`byName`) use `@earendil-works/pi-durable`'s `wrapTool(...)` rather than copying tool definitions with `{ ...tool, execute }`.
**Evidence to check:**
- Inspect `read_only_board.ts` and `oversight_tools.ts` for `wrapTool`.
- Run `read_only_board.test.ts` and `oversight_tools.test.ts` asserting base `executionHints`, `replay`, and schema properties survive wrapping while orchestrator write refusal and `byName` resolution still work.
**Scoring:**
- 1.0 — both modules use `wrapTool(...)` and pass metadata and behavior tests
- 0.5 — one module uses `wrapTool(...)`, the other still uses object spread
- 0.0 — object spread wrappers remain or tool behavior breaks

### C3 — Team leads remain isolated behind `CodingHarnessAdapter`
**Must be true:** Team lead launches and session reads continue to run solely through `coding_harness/` (`pi --mode rpc` in `bwrap`), with zero Pi-specific flags outside `coding_harness/pi/`.
**Evidence to check:**
- Run existing `coding_harness` boundary tests and `no_probe_imports.test.ts`.
**Scoring:**
- 1.0 — `CodingHarnessAdapter` boundary tests pass unchanged
- 0.0 — Pi flags leak outside `coding_harness/pi/` or sandbox isolation weakens

## Regression check

- Board E8 prompt tests and `orchestrator.md` assertions pass.
- Orchestrator still cannot call `board` write actions directly (`post`, `reply`, `set_status`, `create_channel`, `attach`, `detach`).

## Out of scope — do not penalise

- Cross-version fixture migration and static upgrade-readiness test suite (Slice 11)
