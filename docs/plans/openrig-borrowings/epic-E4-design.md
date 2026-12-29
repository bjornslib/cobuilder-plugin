# Epic Technical Solution Design: E4, web settings

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E4

## Scope and Intent

The engineer sets the models for new sessions and a repo list on a Settings tab.
The host keeps them in one YAML config file that every host and environment can
share (ADR-0060). The engineer and the web gateway write that file.

The list of repos only limits. It never grants a repo or a secret. The sub agent
model is a default only. The epic adds no model call and no key field.

The host already resolves each model from a flag, a variable, the `.env` file, or a
default (`model_settings/host_models.ts`). A value in the config file wins over all
four.

## Files Touched

Paths start at `priority-dev/hosts/durable/`, unless they start with
`priority-dev/`.

| Path | Change | Slice |
|---|---|---|
| `host_config/config_file.ts`, `config_source.ts`, `model_check.ts` (new) | Parse, reload, save, check | 17 |
| `package.json` | `yaml` becomes a direct dependency | 17 |
| `model_settings/host_models.ts` | The config file comes first, and each value keeps its source | 17 |
| `team_lead_oversight/oversight_host.ts` | Read the file at each start. Set the orchestrator model at open | 17, 18 |
| `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts` | `start` takes `model` and `subAgentModel` | 17, 19 |
| `engineer_channels/web_gateway.ts`, `web_page_state.ts`, `web_page_host.ts` | `--config`, `POST /api/settings`, and `settings` in the state | 17 |
| `engineer_channels/web_page/settings_pane.js` (new), `index.html`, `page_view.js`, `page_style.css` | The tab | 17 to 19 |
| `priority-dev/tools/machines/lightning_studio/deploy.sh` | `--config <file>` copies a file to the studio. With none, the file stays | 17 |
| `host_config/repo_list.ts` (new) | Refuse an unlisted repo | 18 |
| `coding_harness/pi/sub_agents/` (new), `pi_harness.ts`, `coding_harness.ts` | Agent files for one model. The launch takes any number of files already | 19 |
| `test_support/web_page_preview.ts` (new) | The real page on a fake machine | 17 |

## Types & Signatures

```yaml
# priority.yaml, version 1. Each part but version is optional.
version: 1
repos:
  - <owner>/<name>
models:
  orchestrator: <provider>/<model>
  team_lead: <provider>/<model>
  sub_agent: <provider>/<model>
# limits: added by chief-orchestrator slice 19
```

```ts
// host_config/config_file.ts
export type ModelField = "orchestrator" | "teamLead" | "subAgent"; // YAML: team_lead, sub_agent
export type HostConfig = { version: 1; repos: string[]; models: Partial<Record<ModelField, string>> };
export function parseConfig(text: string): HostConfig; // throws and names the unknown field

// host_config/config_source.ts
export type ValueSource = "config" | "flag" | "variable" | "env file" | "default";
export type ConfigRead = { config: HostConfig; hash: string; error?: string };
export function openConfigSource(o: { file: string; changesFile: string; now(): number }): {
  read(): ConfigRead;
  save(next: HostConfig, baseHash: string): "saved" | "changed" | "refused";
  changes(limit: number): ConfigChange[];
};

// host_config/model_check.ts
export type ModelCheck = (field: ModelField, model: string) => Promise<string | null>;

// host_config/repo_list.ts
export function assertRepoListed(read: ConfigRead, repo: RepoRef): void;
```

**The file.** `--config <file>` names it. The default is `priority.yaml` in the
folder of the store, which is `~/priority-dev-vision/state` on the studio. The
host refuses a path inside the jobs folder or the repos folder. A file that
`--config` names and that does not exist stops the start. A missing default file
means no value. The host reads the file again when its time of change differs.

**Order of values.** The config file, then the flag, then the variable, then the
`.env` file, then the default. The flag of the team lead model is a `--pi-arg` with
`--model` or `--provider`. A `team_lead` value in the file removes both from the Pi
arguments, or the flag would win. A sub agent model that no file sets is the model of
the team lead. To let one environment differ, leave the value out of the file.

**Bad file.** A file with an unknown field or a wrong type gives no value. The page
shows the cause, a save writes nothing, and each repo task is refused.

**Save.** The page sends the values and the hash that it read. A file that changed
since then is not written, and the page says so. A save keeps the comments of the
file, because it edits the parsed `yaml` document. It writes a temporary file,
renames it, and adds one line to `<store>.config-changes.jsonl`.

**Model check.** The team lead check runs the model list of the adapter through
the launch of that team lead, with no sandbox: the model keys and its own secrets. The exact provider and id must be there. The orchestrator check
accepts `nvidia`, `openrouter`, or `ollama` with its key. A shared file can name a
model that one host does not list. A start then fails with the cause (slice 12).

The orchestrator model applies at the next host start. Board slice 27 sets the
instructions of the orchestrator at each start, and slice 17 adds the model to that
call. A restored team lead keeps its saved model.

`assertRepoListed` runs before a secret is read, and before a grant item opens. An
empty list limits nothing. Repo names compare with no regard to letter case.

**Sub agent files.** The Pi adapter returns one agent file for each built-in sub
agent type, with the other files of a start. It adds them only for a team lead with a
board, because any extra file moves the model keys to a pipe in the launch script.
Each start writes them again, so the record holds `subAgentModel` too.
Each file keeps the prompt mode of its built-in type, so a sub agent still gets no
role prompt of the team lead (board slice 31).

## Slice Decomposition

1. **Slice 17**: the config file, its source on the page, the save, the model
   check, and the deploy option. It needs slice 12 and board slice 27.
2. **Slice 18**: the repo list. It needs slices 7 and 17.
3. **Slice 19**: the sub agent default. It needs slice 17 and board slice 26.

`chief-orchestrator` slice 19 adds `limits` to the same file.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 17 | `host_config/config_file.test.ts`, `config_source.test.ts`, `model_check.test.ts`, `oversight_host_config.test.ts`, `web_gateway_settings.test.ts`, `engineer_channels/web_page/settings_pane.test.ts`, `priority-dev/tests/tools/test_studio_deploy.py` | Closed schema, order of values, comments kept, a changed file refused, two hosts with one copy show the same values, a path in the jobs folder refused, deploy keeps the file |
| 18 | `host_config/repo_list.test.ts`, `oversight_host_repo_list.test.ts` | Refusal with no start and no item, case, empty list, bad file |
| 19 | `secret_sharing/team_lead_launch_sub_agents.test.ts` | The real script writes each file, and follows no link. A sub agent gets no role prompt |

Two live checks remain for the studio: the model of a new team lead, and the model
of a real sub agent.

## Risks & Open Questions

- A value in the file hides a variable of `state/host.env`. The source line on the
  page is how the engineer sees it.
- A pull in a git checkout changes a running host at its next read.
- A list through ssh can take longer than the page waits for a request today.
- The Ollama list may not hold ids with a tag. Nobody has checked this.
- A copy of a built-in sub agent prompt can fall behind the package.
- A file in the work folder, or a workflow script, can name another model.
