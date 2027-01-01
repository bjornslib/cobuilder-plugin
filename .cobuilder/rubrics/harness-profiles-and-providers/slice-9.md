# Rubric: Slice 9 — Host-side AWS SSO credential export, expiry detection, and device-code re-auth

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H3
Slice goal: Host-side SSO helper detects expired `~/.aws/sso/cache` or STS credentials, triggers headless device-code re-auth, exports short-lived STS tokens via fd 3 into `bwrap`, and keeps `~/.aws/sso/cache` out of saved profiles and child shells.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1 — Host detects expired AWS SSO cache and STS sessions before launch [CRITICAL]
**Must be true:** `aws_sso_auth.ts` reads `~/.aws/sso/cache` on the host, checks expiration with a safety buffer (e.g. 5 minutes), and classifies sessions as `valid` (returning temporary STS credentials) or `expired` (returning `startUrl`, `region`, and cause).
**Evidence to check:**
- Run `provider_registry/aws_sso_auth.test.ts` with valid, near-expiry, expired, and missing cache fixtures.
**Scoring:**
- 1.0 — valid cache returns STS credentials, and missing, expired, and near-expiry caches trigger `expired` state
- 0.5 — expired cache detected, near-expiry buffer or missing cache mishandled
- 0.0 — host launches a lead with an expired SSO cache without warning or refresh

### C2 — Headless device-code re-auth flow and attention surfacing [CRITICAL]
**Must be true:** When SSO is expired, `runAwsSsoDeviceFlow` invokes headless device-code login (`aws sso login --use-device-code` or OIDC device flow) via `ProcessPort`, emits the `verificationUri` and `userCode` to the host prompt/attention item, and refreshes short-lived STS credentials once approved.
**Evidence to check:**
- Run `aws_sso_auth.test.ts` and `oversight_host` integration test with fake `ProcessPort` simulating device-code output and subsequent STS export.
**Scoring:**
- 1.0 — headless device flow surfaces verification URI and user code, waits cleanly, and yields valid STS credentials
- 0.5 — device flow runs, but fails to surface URI/code through host attention or CLI channel
- 0.0 — re-auth attempts browser open or leaves host hung indefinitely

### C3 — Ephemeral STS credentials pass via fd 3 and cache stays out of sandbox and git
**Must be true:** Exported `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN` pass to the lead over fd 3 (never in agent bash `env`), and `~/.aws/sso/cache` is never bound into `bwrap` or copied into the profile template.
**Evidence to check:**
- Inspect `bwrap` mounts and fd-3 launch tests, and confirm zero `~/.aws/sso/cache` bind or bash env visibility.
**Scoring:**
- 1.0 — STS flows via fd 3 only, bash `env` has zero AWS secrets, and `~/.aws/sso/cache` stays on host
- 0.5 — STS flows via fd 3, but bash `env` isolation check is incomplete
- 0.0 — `~/.aws/sso/cache` is mounted inside `bwrap` or STS keys appear in bash `env`

## Regression check

- Full durable host suite passes.
- `secret_redaction` redacts refreshed `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN` values.

## Out of scope — do not penalise

- `host_config/model_check.ts` 4-provider matrix and OMP/Claude Code parity suite (Slice 10)
