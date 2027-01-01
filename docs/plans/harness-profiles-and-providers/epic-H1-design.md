# Epic Technical Solution Design: H1, saved reproducible harness profile

Feature: harness-profiles-and-providers
Epic ID: harness-profiles-and-providers/H1

## Scope and Intent

Layer A stores a version-controlled, zero-secret Pi harness profile template
and hydrates it deterministically on both local machines and the studio. The
tracked template holds pinned packages (`pi-claude-subscription` `v0.2.5`,
`pi-claude-marketplace` `v0.24.0`), `$VAR`-only model definitions, declarative
plugin and MCP manifests, `claude-sdk.json`, extensions, skills, prompts,
agents, themes, and `npm/package-lock.json`.

Runtime secrets and mutable state (`auth.json`, `sessions/`, `*.local.json`,
`.credentials.json`, and `~/.aws/sso/cache`) stay gitignored and are rejected
by a validator before hydration or launch. A `HarnessProfileAdapter` port behind
`coding_harness/` keeps Pi layout details isolated from future OMP
(`~/.omp/agent/config.yml`, `models.yml`, `agent.db`,
`.omp-plugin/marketplace.json`) and Claude Code (`~/.claude/settings.json`,
`CLAUDE_CONFIG_DIR`, `extraKnownMarketplaces`, `enabledPlugins`) adapters.

## Files Touched

Durable paths start at `priority-dev/hosts/durable/`. Root paths start at the
repository root or `priority-dev/`.

| Path | Change | Slice |
|---|---|---|
| `priority-dev/harness_profiles/pi/` (new) | Versioned Pi template: `settings.json`, `models.json`, `claude-plugins.json`, `claude-sdk.json`, `mcp.json`, `extensions/`, `skills/`, `prompts/`, `agents/`, `themes/`, `npm/package.json`, `npm/package-lock.json` | 1 |
| `.gitignore` | Ignore `auth.json`, `sessions/`, `*.local.json`, `.credentials.json`, and AWS SSO cache paths | 1 |
| `harness_profiles/profile_manifest.ts`, `profile_validator.ts` (new) | Schema parser and zero-secret guard rejecting literal tokens and secret filenames | 1 |
| `harness_profiles/profile_hydrate.ts` (new) | Runs `npm ci`, `pi update --extensions`, and `claude-plugins.json` marketplace apply | 2 |
| `priority-dev/tools/machines/lightning_studio/on_start.sh`, `deploy.sh` | Hydrate from `priority-dev/harness_profiles/pi/` into `team-lead-agent` | 2 |
| `secret_sharing/team_lead_launch.ts`, `team_lead_launch.sh` | Mount hydrated `npm` read-only and copy zero-secret template per lead start | 2 |
| `harness_profiles/profile_adapter.ts`, `pi_profile_adapter.ts`, `omp_profile_adapter.ts`, `claude_code_profile_adapter.ts` (new) | Adapter port for Pi (active), OMP, and Claude Code profile layouts | 3 |
| `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_harness.ts` | Expose profile layout without leaking Pi filenames into `no_harness_facts.test.ts` | 3 |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | Register `harness_profiles/` module and edges | 3 |

## Types & Signatures

```ts
// harness_profiles/profile_manifest.ts
export type PiProfileSettings = {
  packages: ReadonlyArray<string>; // pinned e.g. "jkeskikangas/pi-claude-subscription@0.2.5"
};

export type PiClaudePluginsManifest = {
  autoapply: true;
  marketplaces: ReadonlyArray<{ name: string; source: string }>;
  plugins: ReadonlyArray<{ name: string; marketplace: string; enabled: boolean }>;
};

export type PiClaudeSdkConfig = {
  pathToClaudeCodeExecutable: string;
};

// harness_profiles/profile_validator.ts
export type ValidationResult = { ok: boolean; errors: string[] };
export function validateZeroSecretProfile(profileDir: string): Promise<ValidationResult>;

// harness_profiles/profile_hydrate.ts
export type HydrateOptions = {
  profileDir: string;
  targetAgentDir: string;
  offline?: boolean;
};
export function hydrateProfile(ports: ProcessPort, opts: HydrateOptions): Promise<void>;

// harness_profiles/profile_adapter.ts
export type HarnessKind = "pi" | "omp" | "claude-code";
export type ProfileLayout = {
  harness: HarnessKind;
  agentDirVariable: string;
  configFiles: readonly string[];
  ignoredGlobs: readonly string[];
};
export interface HarnessProfileAdapter {
  readonly harness: HarnessKind;
  layout(): ProfileLayout;
  validate(profileDir: string): Promise<ValidationResult>;
  exportConfig(input: { models: Record<string, string> }): Record<string, string>;
}
```

**Zero-secret validator.** `validateZeroSecretProfile` recursively inspects the
profile directory and fails if any entry matches `auth.json`, `sessions/`,
`*.local.json`, `.credentials.json`, or `sso/cache`. It also parses
`models.json` and `mcp.json` to ensure API key or bearer fields hold only
`$VAR` placeholders (`^\$\{?[A-Z][A-Z0-9_]*\}?$`), never raw credentials.

**Hydration sequence.** `hydrateProfile` runs `validateZeroSecretProfile` first.
It then stages the clean template into `targetAgentDir`, runs
`npm ci --omit=peer --legacy-peer-deps` inside `npm/`, runs
`pi update --extensions` unless `offline` is set, and confirms
`claude-plugins.json` has `autoapply: true` for `pi-claude-marketplace`.

**OMP and Claude Code adapters.** `omp_profile_adapter.ts` models
`~/.omp/agent/config.yml`, `models.yml`, `agent.db` (ignored), and
`.omp-plugin/marketplace.json`. `claude_code_profile_adapter.ts` models
`~/.claude/settings.json`, `CLAUDE_CONFIG_DIR`, `extraKnownMarketplaces`, and
`enabledPlugins`. Neither starts an RPC team lead in this epic, and both emit
schema-valid manifests for parity tests.

## Slice Decomposition

1. **Slice 1:** Version-controlled Pi profile template (`settings.json`,
   `models.json`, `claude-plugins.json`, `claude-sdk.json`, `mcp.json`,
   `npm/package-lock.json`), `.gitignore` rules, and `validateZeroSecretProfile`.
2. **Slice 2:** `hydrateProfile`, `on_start.sh` and `deploy.sh` wiring, and
   `team_lead_launch.sh` sandboxed template instantiation.
3. **Slice 3:** `HarnessProfileAdapter` port with Pi, OMP, and Claude Code
   adapters wired through `coding_harness/` while keeping
   `no_harness_facts.test.ts` green.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 1 | `harness_profiles/profile_validator.test.ts` | Rejects `auth.json`, `sessions/`, `*.local.json`, `.credentials.json`, AWS SSO cache, and literal tokens in `models.json`, and accepts `$VAR` refs and pinned `settings.json` |
| 2 | `harness_profiles/profile_hydrate.test.ts`, `priority-dev/tests/tools/test_studio_deploy.py` | Hydration invokes validator, `npm ci`, and `pi update --extensions` cleanly, and `on_start.sh` and `team_lead_launch.sh` assemble read-only `npm` bind with zero secret leakage |
| 3 | `harness_profiles/profile_adapter.test.ts`, `coding_harness/no_harness_facts.test.ts` | Pi layout matches live launch, OMP and Claude Code adapters emit valid config/marketplace layouts, and zero Pi tokens leak outside `coding_harness/pi/` and `harness_profiles/pi/` |

## Risks & Open Questions

- `pi update --extensions` requires network access unless cached under
  `npm/package-lock.json`. `on_start.sh` needs an offline-safe fallback when
  lockfile artifacts already exist.
- `pi-claude-marketplace` (`v0.24.0`) writes resolved plugin caches inside the
  target agent folder. `team_lead_launch.sh` must stage writable plugin caches
  per job or pre-bake them during studio hydration so `bwrap --remount-ro /`
  never blocks plugin reads.
