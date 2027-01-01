# Rubric: Slice 6 — Native `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` wiring

Feature: durable-native-leverage
Epic: durable-native-leverage/D2
Slice goal: `UsageDoc` (`pi.usage`) reports orchestrator token and cost spend per model and tool, and `DURABLE_TELEMETRY_SCHEMA` emits content-free submission, phase, and report traces.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — `UsageDoc` exposes orchestrator spend per model and tool [CRITICAL]
**Must be true:** `team_lead_oversight/durable_telemetry.ts` reads Durable's built-in `UsageDoc` for the orchestrator conversation and surfaces token counts and USD cost in `web_page_state.ts` and `day_report.ts` alongside team lead figures.
**Evidence to check:**
- Inspect `durable_telemetry.ts`, `web_page_state.ts`, and `day_report.ts` for `UsageDoc` imports and snapshot reads.
- Run tests with scripted model turns asserting exact model and tool spend totals match `UsageDoc`.
**Scoring:**
- 1.0 — `UsageDoc` spend is wired into host state and day report and matches model/tool totals
- 0.5 — `UsageDoc` is read, but tool bucket or day report integration is incomplete
- 0.0 — `UsageDoc` is unused or reports zero/wrong totals

### C2 — `DURABLE_TELEMETRY_SCHEMA` emits content-free spans and events [CRITICAL]
**Must be true:** The host attaches a `TelemetryContext` matching `DURABLE_TELEMETRY_SCHEMA` (`pi.durable.submit`, `pi.durable.phase`, `pi.durable.report`) and verifies emitted records contain IDs and fixed vocabulary attributes only with zero prompt, entry, or secret text.
**Evidence to check:**
- Inspect `durable_telemetry.ts` and `oversight_host.ts`.
- Run `durable_telemetry.test.ts` with a secret string in prompts and tool results, asserting no telemetry span or event contains secret or prompt content.
**Scoring:**
- 1.0 — telemetry sink receives `pi.durable.submit` and `pi.durable.phase` traces, and content-free assertion passes
- 0.5 — telemetry context wired, but content-free redaction assertion is missing
- 0.0 — `DURABLE_TELEMETRY_SCHEMA` is unused or leaks prompt/secret text

## Regression check

- Team lead `figures` (`statsLine`) remain intact alongside orchestrator spend.
- Existing `GET /api/state` and `GET /api/day/<date>` fields remain backward compatible.

## Out of scope — do not penalise

- Live SSE / Chord pushing of spend updates (Slices 7 and 8)
- Cost target limits from `chief-orchestrator`
