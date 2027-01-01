# Rubric: Slice 3 — Settings holds the fallbacks

Feature: ensemble-shapes
Epic: ensemble-shapes/S1
Slice goal: You save an ordered list on the Settings tab. A model that no list holds is refused with the cause.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Config YAML parses and saves `team_lead_fallbacks` safely [CRITICAL]
**Must be true:** `priority.yaml` accepts `models.team_lead_fallbacks` as an ordered list of `provider/model` strings. The schema is closed: unknown fields and non-list or malformed entries throw with field/index only (never echoing a value that could be a secret). Saving preserves existing YAML comments and `repo_access`, removes the key when saved empty, and records `"teamLeadFallbacks"` in the change log.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- config_file config_source web_gateway_settings`.
- Inspect `host_config/config_file.ts` (`FALLBACKS_KEY`, `fallbackList`) and `host_config/config_source.ts`.
**Scoring:**
- 1.0 — parse, closed schema, comment preservation, secret-free errors, empty removal, and change log all hold and pass tests
- 0.5 — parses and saves, but comment preservation or secret-free error check is untested
- 0.0 — saving corrupts `repo_access`/comments, leaks values in errors, or accepts malformed fields

### C2 — `POST /api/settings` refuses unknown models, stale hashes, and tokenless requests [CRITICAL]
**Must be true:** Every newly added fallback model is validated via `settings.check("teamLead", model)` (model list check). An unlisted model returns HTTP `400` with `field: "teamLeadFallbacks"` and the cause, leaving the file byte-for-byte unchanged. A stale hash returns `409`. Requests without the page bearer token are rejected (`401`/`403`).
**Evidence to check:**
- Run `host_config/web_gateway_settings.test.ts` and `engineer_channels/web_gateway.test.ts`.
- Inspect `engineer_channels/web_settings.ts` (`refusedFallback`, `saveSettings`).
- Verify `POST /api/settings` with an unknown model, a non-array `teamLeadFallbacks`, an unknown top-level key, a stale hash, and no token.
**Scoring:**
- 1.0 — all validation, 400/409/auth rejections, and unchanged-file invariants hold and pass tests
- 0.5 — unknown model refusal works, but one validation edge (stale hash, unknown key, or auth check) lacks test coverage
- 0.0 — an unlisted model is saved to `priority.yaml`, or bad saves mutate the file

### C3 — Settings tab UI edits, orders, and shows fallback errors
**Must be true:** The Settings tab renders the `Fallbacks` input (`#setting-teamLeadFallbacks`), parses comma-separated names in order, tracks unsaved edits without poll overwrite, displays `"Not saved yet"` / `"Saved."` / field error `#setting-teamLeadFallbacks-error`, and renders `"fallbacks for team leads"` in the change history.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- settings_pane settings_repos`.
- Inspect `engineer_channels/web_page/index.html` and `engineer_channels/web_page/settings_pane.js`.
- Check the real page with `test_support/web_page_preview.ts` or headless DOM checks for zero console errors.
**Scoring:**
- 1.0 — UI renders, edits, preserves order, shows refusal errors inline, and passes component + preview checks
- 0.5 — component tests pass, but browser preview check was skipped
- 0.0 — Fallbacks field is missing, loses order, or ignores 400 field errors

### C4 — Saved fallbacks apply at the next failure without host restart
**Must be true:** `oversight_host.ts` reads `teamLeadFallbacks` from the config file on each failure so a Settings save takes effect immediately for running and new team leads.
**Evidence to check:**
- Inspect `team_lead_oversight/oversight_host.ts` (`models: () => ...`).
- Verify a test where fallbacks are updated on disk or via `saveSettings` after host start and used on the next provider failure without restarting the host.
**Scoring:**
- 1.0 — immediate effect is wired and verified by test
- 0.5 — wired in `oversight_host.ts`, but no test changes fallbacks after host start
- 0.0 — fallbacks are cached at startup and ignore Settings saves until restart

## Regression check

- All existing Settings tests (`web_gateway_settings.test.ts`, `settings_pane.test.ts`, `settings_repos.test.ts`) pass.
- No secret or model key appears in `GET /api/state` or `priority.yaml` error messages.

## Out of scope — do not penalise

- Fallbacks for the orchestrator, sub agents, inspector, or stop reader (only team leads have fallbacks)
- Live studio verification (slice 4)
