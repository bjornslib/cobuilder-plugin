# Rubric: Slice 1 — Profile manifest, zero-secret template, and gitignore guard

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H1
Slice goal: A committed Pi profile template holds pinned `settings.json`, `$VAR`-only `models.json`, `claude-plugins.json`, `claude-sdk.json`, `mcp.json`, and `npm/package-lock.json`, and passes zero-secret validation that rejects secret files and literal tokens.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host -- harness_profiles/profile_validator.test.ts`

## Criteria

### C1 — Complete zero-secret Pi profile template [CRITICAL]
**Must be true:** `priority-dev/harness_profiles/pi/` contains `settings.json` with version-pinned `packages` (including `pi-claude-subscription` and `pi-claude-marketplace`), `models.json` with `$VAR` references only, `claude-plugins.json` (`autoapply: true`), `claude-sdk.json` (`pathToClaudeCodeExecutable`), `mcp.json`, `extensions/`, `skills/`, `prompts/`, `agents/`, `themes/`, and `npm/package-lock.json`.
**Evidence to check:**
- List files in `priority-dev/harness_profiles/pi/` and read `settings.json`, `models.json`, `claude-plugins.json`, `claude-sdk.json`, and `mcp.json`.
- Confirm zero literal keys or tokens appear in any tracked file.
**Scoring:**
- 1.0 — all required files exist with pinned versions and `$VAR`-only credentials
- 0.5 — files exist, but at least one package lacks a pinned version or `autoapply: true` is missing
- 0.0 — template files are missing or hold literal secrets

### C2 — Validator rejects forbidden secret files and inline tokens [CRITICAL]
**Must be true:** `validateZeroSecretProfile` rejects `auth.json`, `sessions/`, `*.local.json`, `.credentials.json`, and `~/.aws/sso/cache` entries inside a profile directory, and rejects non-`$VAR` secret literals in `models.json` and `mcp.json`.
**Evidence to check:**
- Run `harness_profiles/profile_validator.test.ts`.
- Verify test cases cover each forbidden file pattern and inline token string.
**Scoring:**
- 1.0 — all forbidden patterns and inline secrets fail validation with clear error names
- 0.5 — rejects secret files, but misses inline literals or one forbidden pattern
- 0.0 — validator passes a directory containing `auth.json` or an inline API key

### C3 — Gitignore blocks all local secret and state files
**Must be true:** `.gitignore` ignores `auth.json`, `sessions/`, `*.local.json`, `.credentials.json`, and AWS SSO cache paths so `git status` never stages runtime credentials.
**Evidence to check:**
- Inspect `.gitignore` and test with `git check-ignore` on sample paths inside the profile directory.
**Scoring:**
- 1.0 — `git check-ignore` matches all five secret/state patterns
- 0.5 — four patterns match, one is missing
- 0.0 — secret or session files would be tracked by git

## Regression check

- All existing tests under `priority-dev/hosts/durable` continue to pass.
- No live key, token, or credential file exists in `git status`.

## Out of scope — do not penalise

- Running `npm ci` or `pi update --extensions` on the studio (Slice 2)
- OMP and Claude Code profile adapters (Slice 3)
- Four-provider authentication logic (Slices 4 to 10)
