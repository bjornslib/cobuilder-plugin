# Epic Technical Solution Design: S1 - Provider recovery

Feature: ensemble-shapes
Epic ID: ensemble-shapes/S1

## Scope and Intent

When a model provider ends a team lead turn with an error, the host must not show an empty reply or mark the lead as done.
Instead, the host classifies the provider failure, displays `provider failed` with the reason, suppresses redundant stop reading, retries transient errors with backoff (1, 2, and 5 minutes), switches to fallback models configured on the Settings tab, and opens one `question` attention item when nothing remains to try.

Only team leads have fallbacks. The orchestrator, sub agents, workspace inspector, and stop reader have none.
Slices 1 to 3 were built on branch `design/openrig-borrowings` (`f8752d49`, `73d7d630`) before this plan and await independent rubric scoring.
Slice 4 proves the recovery live on the studio.

## Files Touched

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.

| Path | Change | Slice |
|---|---|---|
| `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_session.ts` | `ProviderFailureKind`, `ProviderFailure`, and `piSession.providerFailure` | 1 |
| `stop_delivery/deliver_stop.ts`, `stop_delivery/team_lead_data_quote.ts` | Skip `priority read` on provider error; include `providerFailure` row; post to lead thread; admit quiet host record during recovery | 1, 2 |
| `team_lead_registry/team_lead_status.ts`, `engineer_channels/web_page_state.ts`, `engineer_channels/web_page/lead_row.js`, `page_rules.js` | Show `status: "provider failed"` and `reading.provider` | 1 |
| `provider_recovery/recovery_step.ts`, `provider_recovery/provider_recovery.ts` | New: pure step selector (`RETRY_WAITS_MS = [60_000, 120_000, 300_000]`) and durable recovery state machine (`priority.provider_recoveries`) | 2 |
| `team_lead_oversight/oversight_host.ts`, `stop_delivery/rpc_team_lead_route.ts`, `team_lead_registry/team_lead_records.ts` | Wire `providerRecovery` into stop delivery and host start; `route.restart(childId, model)` and `saveLeadModel` | 2 |
| `priority-dev/agents/orchestrator.md` | Instruct the orchestrator not to steer a failed provider stop | 2 |
| `host_config/config_file.ts`, `host_config/config_source.ts`, `engineer_channels/web_settings.ts`, `engineer_channels/web_page/settings_pane.js`, `index.html` | Add `models.team_lead_fallbacks` in YAML config, validate on `POST /api/settings`, render Fallbacks field on Settings tab | 3 |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | Record `provider_recovery` module and edges added in S1 | 1, 2 |
| `docs/plans/ensemble-shapes/live/slice-4-record.md` | New: live studio verification record | 4 |

## Types & Signatures

```ts
// coding_harness/coding_harness.ts
export type ProviderFailureKind = "rate limit" | "unavailable" | "no credit" | "key refused" | "other";
export type ProviderFailure = { kind: ProviderFailureKind; message: string };

// provider_recovery/recovery_step.ts
export const RETRY_WAITS_MS: readonly number[] = [60_000, 120_000, 300_000];
export type RecoveryStep = { do: "wait"; ms: number } | { do: "switch"; model: string } | { do: "ask" };
export type RecoveryFacts = {
  kind: ProviderFailureKind;
  failures: number;
  model: string;
  tried: readonly string[];
  models: readonly string[];
};
export function recoveryStep(facts: RecoveryFacts): RecoveryStep;

// provider_recovery/provider_recovery.ts
export type RecoveryPlan = { text: string; asks: boolean };
export type ProviderRecovery = {
  failed(childId: string, leafId: string, failure: ProviderFailure): Promise<RecoveryPlan>;
  answered(childId: string): Promise<void>;
  start(): Promise<void>;
  close(): void;
};
```

**Classification order (`pi_session.ts`).** `FAILURE_KINDS` checks `no credit` before `rate limit` because OpenAI returns HTTP 429 on an empty quota.
Missing or empty `errorMessage` on an assistant message with `stopReason === "error"` becomes `kind: "other"` with `"The provider gave no message."`.

**Step policy (`recovery_step.ts`).** `rate limit` and `unavailable` wait 1, 2, then 5 minutes on the current model before switching.
`no credit`, `key refused`, and `other` switch immediately.
`no credit` and `key refused` exclude all candidate models from the failing provider.

**Quiet stop delivery (`deliver_stop.ts`, `host_input.ts`).** When `recovery.asks === false`, `deliver_stop` still posts the failure summary to the lead thread and calls `noteHostRecord`, which records the stop in the orchestrator context without triggering an orchestrator turn.

## Slice Decomposition

1. **Slice 1** detects provider failures in the session file, skips stop reading, posts the failure to the lead thread, and shows `provider failed` on the page.
2. **Slice 2** adds wait retries, fallback switching, persistent `priority.provider_recoveries` across restarts, quiet orchestrator notes, and the `cannot go on` question item.
3. **Slice 3** adds `models.team_lead_fallbacks` to `priority.yaml`, validates models on `POST /api/settings`, and adds the Fallbacks field on the Settings tab.
4. **Slice 4** verifies real rate-limit waiting and real model fallback switching on the studio.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 1 | `stop_delivery/provider_failure.test.ts` | Failure classification order, non-empty `lastResponse`, skipped `priority read`, lead thread entry, `provider failed` status, reset on next answer, secret redaction |
| 2 | `provider_recovery/recovery_step.test.ts`, `provider_recovery/provider_recovery.test.ts` | Wait schedule, immediate switch on `401`/`402`/`other`, provider exclusion, unrunnable model skip, host restart recovery, quiet orchestrator turn suppression, question item when exhausted |
| 3 | `host_config/web_gateway_settings.test.ts`, `host_config/config_file.test.ts`, `engineer_channels/web_page/settings_pane.test.ts` | YAML parse and comment-preserving save, unknown field and bad model refusal (400/409), Settings UI editing and error rendering, immediate effect on recovery |
| 4 | `docs/plans/ensemble-shapes/live/slice-4-record.md` | Live studio run showing rate-limit wait, fallback model completion, no secret leaks, full test suite pass |

## Risks & Open Questions

- **Missing `boundary.yaml` update:** `provider_recovery/` and its edges from `deliver_stop.ts` and `oversight_host.ts` were not added to `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- **Silent failure in `attempt()`:** In `provider_recovery.ts`, if `d.steer(childId, CONTINUE_TEXT)` returns `"refused"` or `d.restart(childId)` throws inside the timer callback, the error is logged to `console.error` only. The recovery record remains stored with no timer and no attention item.
- **Crash window before `d.ask`:** In `provider_recovery.ts`, `plan()` deletes `Recoveries` before calling `d.ask()`. A host crash between those two calls leaves neither an active recovery nor an open question item.
- **Last-message check on steer:** `piSession.providerFailure` inspects only `entries.findLast((e) => e.type === "message")`. A steer written after a failed turn before stop delivery can mask the error.
- **Untested quiet turn and `provider_recovery` SIGKILL:** `provider_recovery.test.ts` closes the host gracefully and does not assert that the orchestrator ran zero turns during recovery. `agents/orchestrator.md` rule compliance is unverified by a blind run.
- **Text patterns from one provider:** Only NVIDIA 429 text was observed live. Other providers may need additional regexes in `FAILURE_KINDS`.
- **Unclosed `cannot go on` item:** The question item closes only when the engineer answers it, not automatically if the lead later recovers.
- **Cost before S2:** Fallback models can be paid models; no budget cap stops them until S2 slice 6.
