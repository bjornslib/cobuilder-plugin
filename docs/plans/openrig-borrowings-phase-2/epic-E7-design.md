# Epic Technical Solution Design: E7, web settings

Feature: openrig-borrowings-phase-2
Epic ID: E7

## Scope and Intent

The engineer sets the models for new sessions and a repo list on a Settings tab.
The host keeps them in `<store>.settings.json` (ADR-0058). Only the web gateway
writes that file. The host reads it again when it changes, as `policy_source/`
does for the policy file.

The list of repos only limits. It never grants a repo or a secret. The sub agent
model is a default only. The epic adds no model call and no key field on the page.

**Grant guard.** No orchestrator tool, team lead stop, chat message, or Telegram
message writes the settings file. The file has no field for a secret, a check, or
a policy, and `settingsOf` refuses an unknown field. A restore takes its model
and its names from the saved team lead state, and never from the settings.

The epic builds after E0 and E1 of `docs/plans/openrig-borrowings/`. None of that
code exists yet. Slice 1 needs slice 3 of E1. Slice 2 needs slice 1 of E0.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| File | Slice | Change |
|---|---|---|
| `web_settings/settings_file.ts` (new) | 1, 2, 3 | Parse and check the settings shape |
| `web_settings/settings_source.ts` (new) | 1 | Read, reload, save by rename, change log |
| `web_settings/model_check.ts` (new) | 1, 3 | The cause that refuses a model name, or none |
| `web_settings/repo_list.ts` (new) | 2 | Refuse a repo that the list does not hold |
| `stop_delivery/model_check.ts` (from E1) | 1 | Add `listModels` |
| `stop_delivery/team_lead_route.ts` | 1, 3 | `start` options gain `model` and `subAgentModel` |
| `stop_delivery/rpc_team_lead_route.ts` | 1, 3 | Replace model flags, pass the sub agent files |
| `team_lead_oversight/oversight_host.ts` | 1, 2, 3 | Read settings at each start, apply the orchestrator model |
| `engineer_channels/web_gateway.ts` | 1 | `POST /api/settings` |
| `engineer_channels/web_page_state.ts` | 1 | `settings` in `GET /api/state` |
| `engineer_channels/web_page_host.ts` | 1 | Open the source, choose the orchestrator model |
| `engineer_channels/web_page/index.html`, `page_view.js`, `page_rules.js`, `page_style.css` | 1 | The Settings tab and a longer save timeout |
| `engineer_channels/web_page/settings_pane.js` (new) | 1, 2, 3 | The form and the change list |
| `secret_sharing/sub_agent_files.ts` (new) | 3 | Build the agent files for one model |
| `secret_sharing/sub_agents/general-purpose.md`, `Explore.md`, `Plan.md`, `NOTICE` (new) | 3 | Copies of the built-in prompts, with the MIT notice |
| `secret_sharing/team_lead_launch.ts`, `team_lead_launch.sh` | 3 | Write the agent files once, in the new agent folder |
| `test_support/web_page_preview.ts` (new) | 1 | The real page on a fake machine, for browser checks |
| `web_settings/live-run-record.md` (new) | 1, 3 | The live checks, or why they did not run |

## Types & Signatures

### Settings file (slice 1)

```ts
// web_settings/settings_file.ts
export type ModelField = "orchestrator" | "teamLead" | "subAgent"; // subAgent arrives in slice 3
export type WebSettings = { version: 1; models: Partial<Record<ModelField, string>>; repos: string[] };
export const NO_SETTINGS: WebSettings;
export class SettingsError extends Error {}
export function parseSettings(text: string): WebSettings;    // the file
export function settingsOf(value: unknown): WebSettings;     // the POST body
export function changedFields(before: WebSettings, after: WebSettings): string[];

// web_settings/settings_source.ts
export type SettingsRead = { settings: WebSettings; error?: string };
export type SettingsChange = { time: string; author: "engineer"; changed: string[] };
export type SettingsSource = {
  read(): SettingsRead;                       // reloads when mtime or size changes
  save(next: WebSettings, author: "engineer"): SettingsChange | null; // null: nothing changed
  changes(limit: number): SettingsChange[];   // newest first
};
export function openSettingsSource(o: { file: string; now(): number; log?(message: string): void }): SettingsSource;
```

`version` is 1. An unknown field fails. A model is `<provider>/<model>` with no
space, quote, or line break. A missing file means `NO_SETTINGS`, and the host
does not create it. A file that does not load gives `NO_SETTINGS` and `error`.
`save` then throws and writes nothing. `save` writes `<file>.tmp`, renames it,
and appends one line to `<file>.changes.jsonl`.

### Model check (slice 1)

```ts
// web_settings/model_check.ts
export type ModelCheck = (field: ModelField, model: string) => Promise<string | null>; // the cause, or null
export function createModelCheck(d: {
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
  teamLeadModels?: () => Promise<string>; // the output of pi --list-models
  sandbox: boolean;                       // used from slice 3
}): ModelCheck;

// stop_delivery/model_check.ts (E1 adds modelListed)
export function listModels(d: { ports: ProcessPort; launch?: LaunchOptions; folder: string }): Promise<string>;
```

- Team lead and sub agent: with a vault, `listModels` runs
  `inspectorArgv(launch, ["--list-models"], folder)`. With none, it runs
  `pi --list-models`. `modelListed` needs the exact provider and id.
- The cause names the model and one of two faults. The list holds no row of that
  provider (no key, or no `models.json` entry). Or it holds no such id.
- A machine that does not answer, or a host with no team lead route, refuses the
  change with that cause.
- Orchestrator: the provider is `nvidia`, `openrouter`, or `ollama`, and its key
  variable is set in the host. For `nvidia` and `openrouter`, the pi-ai catalogue
  must hold the exact id. For `ollama`, see Risks.

### Orchestrator model (slice 1)

```ts
// engineer_channels/web_page_host.ts
function orchestratorModelOf(read: SettingsRead, flag: string | undefined, check: ModelCheck): Promise<string>;
```

The order is the settings file, then `--model`, then `DEFAULT_MODEL`. A file
value that fails the check falls back to the flag, with one log line.

`startOversightHost` must call `root.configure({ model }, context)` after
`harness.root` and before `harness.resume`. Without that call, a stored
orchestrator keeps its first model.

### Team lead model (slice 1)

```ts
// stop_delivery/team_lead_route.ts, on top of the E0 and E1 options
start(task, options?: { secrets?: string[]; repo?: RepoRef | null; model?: string;
  subAgentModel?: string; // slice 3
  save?(lead: LeadDescriptor & { model: string }): Promise<void> }): Promise<{ childId: string; sessionFile: string }>;

// team_lead_oversight/oversight_host.ts
export type OversightHostOptions = { /* ... */ settings?: SettingsSource };
```

With `model`, the route removes `--model`, `--provider`, and `--models` (and
`--model=`) from `piArgs`. It adds `--provider <p> --model <id>`. It does this
with a launch and also with the plain `pi --mode rpc` command. It first checks
the exact id with `listModels`. E1 saves the model in the team lead state. A
restore uses that saved model and never the settings.

### Gateway, state, and page (slice 1)

```ts
// engineer_channels/web_gateway.ts
export type ServeWebPageOptions = { /* ... */ settings?: { source: SettingsSource; check: ModelCheck } };
// engineer_channels/web_page_state.ts
settings?: { models: WebSettings["models"]; repos: string[]; error?: string; changes: SettingsChange[] };
```

`POST /api/settings` takes the whole `WebSettings`. The answers are:

- 401 with no page token.
- 400 with `{ error, field }` for a bad shape or a refused model.
- 409 for a file that does not load.
- 200 with the saved settings.

It checks each model that changed. One refusal saves nothing.

The pane keeps the typed values while the page polls each two seconds. The save
uses its own timeout of 90 seconds, not `SEND_TIMEOUT_MS`. The pane follows
`mockups/web-settings.html`, subject to Gate 2b.

### Repo list (slice 2)

```ts
// web_settings/repo_list.ts
export function assertRepoListed(read: SettingsRead, repo: RepoRef): void; // throws with the cause
```

`startTeamLead` calls it for the repo of the E0 grant, before it reads a secret
or starts a route. Names compare without regard to case. An empty list limits
nothing. A file that does not load refuses every repo task, because the limit is
unknown. A task with no repo starts as before. A restore does not check the list.

`settingsOf` accepts a repo entry only when `repoOf("repo:" + entry)` gives the
same owner and name. The pane says that the GitHub token still reaches each repo
that the token allows.

### Sub agent model (slice 3)

```ts
// secret_sharing/sub_agent_files.ts
export type AgentFile = { name: "general-purpose" | "Explore" | "Plan"; text: string };
export function subAgentFiles(model: string): AgentFile[];

// secret_sharing/team_lead_launch.ts
export function teamLeadArgv(o: LaunchOptions & { names: string[]; sessionFile: string; workDir?: string; agentFiles?: AgentFile[] }): string[];
```

The script gets a count and then name and text pairs, after the `session` value.
`gitArgv` passes a count of 0. The script writes `$agent/agents/<name>.md` inside
the `if [ ! -d "$agent" ]` block, after the template copy. So a restart keeps the
files that the team lead started with. An inspector gets none.

The host must not write these files itself. A folder that exists stops the
template copy.

`@tintinweb/pi-subagents` 0.27.0 has three built-in types. A file replaces the
whole definition, so each copy holds these values:

| File | Values that the copy must keep |
|---|---|
| `general-purpose.md` | `display_name: Agent`, `prompt_mode: append`, `allowed_subagents: all`, empty body, all tools |
| `Explore.md` | `tools: read, bash, grep, find, ls`, `prompt_mode: replace`, the read-only prompt |
| `Plan.md` | `tools: read, bash, grep, find, ls`, `prompt_mode: replace`, the read-only prompt |

With no `--sandbox`, the gateway refuses a `subAgent` value and names the reason.

## Slice Decomposition

1. **Slice 1, the page sets the models.** Settings file, source, route, tab,
   model check, team lead start option, and the orchestrator model at start.
2. **Slice 2, the repo list limits.** Repo entries in the file and pane, and the
   check at each start. It needs slice 1 and the E0 grant.
3. **Slice 3, the sub agent default.** The third model field, the agent files,
   and the launch change. It needs slice 1.

## Test Plan

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`.
No test uses the network or a real machine.

| Slice | Test files (new) | What they assert |
|---|---|---|
| 1 | `web_settings/settings_source.test.ts` | Parse, reload, save by rename, one change line, no overwrite of a broken file |
| 1 | `web_settings/model_check.test.ts` | Exact id, two causes, orchestrator providers and keys |
| 1 | `stop_delivery/rpc_team_lead_route_models.test.ts` | The argv holds one model, with and without a launch |
| 1 | `team_lead_oversight/oversight_host_settings.test.ts` | A second open of one store uses the new orchestrator model. A restored team lead keeps its model |
| 1 | `engineer_channels/web_gateway_settings.test.ts`, `web_page/settings_pane.test.ts` | Token, refusals, state, and a form that keeps typed text |
| 2 | `web_settings/repo_list.test.ts`, `team_lead_oversight/oversight_host_repo_list.test.ts` | Refusal with no start, case, empty list, broken file, no grant |
| 3 | `secret_sharing/team_lead_launch_sub_agents.test.ts` | The real script writes three files once, with the fake `bwrap` of `sandbox_launch_fixture.ts` |

Each browser check uses `node hosts/durable/test_support/web_page_preview.ts`. It
prints a page URL. Its fake machine lists a fixed set of models.

The new tests use fake ports. The launch test runs the real bash script, so run
it on Linux, as the other launch tests run. The first plan has tests that need
`/proc`, so run the full suite on Linux.

Two live checks remain for the team lead machine. `get_state` must show the
saved model on a new team lead. A real sub agent must run on the sub agent model.

## Risks & Open Questions

Facts in the code that the slices must handle:

- `harness.root` returns an existing root and ignores `options.agent`
  (`node_modules/@earendil-works/pi-durable/dist/harness/harness.js:285`). A
  local run on 2026-12-26 showed that the stored model did not change. So
  `--model` today has no effect on an old store
  (`team_lead_oversight/oversight_host.ts:221`). The stored instructions are also
  never updated.
- With no `--vault-dir`, the route runs `pi --mode rpc --session` with no model
  flags (`stop_delivery/rpc_team_lead_route.ts:98`).
- Pi has no built-in `ollama` provider. A local run of Pi 1.11.0 with only
  `OLLAMA_API_KEY` listed no model, and it exited 0. An `ollama/` name is listed
  only when `models.json` of the agent folder defines it.
- The `ollama` orchestrator provider accepts any id
  (`conversation_host/orchestrator_model.ts:19`). The host has no list for it.
  This design reads the model list of the Ollama service at save. Nobody has
  checked that the list holds ids with a tag.
- The page stops a request after 10 seconds (`web_page/page_rules.js:14`). A list
  through ssh can take longer.
- Each sandboxed inspector run leaves a copy of the agent folder under `/tmp` on
  the team lead machine (`secret_sharing/team_lead_launch.sh`, mode 2). Each
  model check adds one.
- `route.start` does not wait for Pi to answer
  (`stop_delivery/rpc_team_lead_route.ts:143`). A dead Pi looks like a start.

Limits of the sub agent default, from the package source of 0.27.0:

- A file `model` beats the `model` argument of the `Agent` tool. A workflow
  script that names a model still beats the file.
- A new sub agent type with no `model` uses the model of the team lead.
- A file in `.pi/agents/` or `.agents/agents/` of the work folder wins. A team
  lead can also edit its own agent folder.
- A model that the sub agent cannot use falls back to the parent with no error.
- A file copy loses the built-in mark. A workflow `general-purpose` agent can
  then start its own sub agents, which the built-in cannot.
- The team lead machine may run another package version. The copies can then fall
  behind.

The open questions of this epic are lines 4, 8, and 9 of `01-product.md`.
