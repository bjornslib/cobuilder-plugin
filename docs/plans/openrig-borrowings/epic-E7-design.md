# Epic Technical Solution Design: E7, web settings

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E7

## Scope and Intent

The engineer sets the models for new sessions and a repo list on a Settings tab.
The host keeps them in `<store>.settings.json` (ADR-0060). Only the web gateway
writes that file.

The list of repos only limits. It never grants a repo or a secret. The sub agent
model is a default only. The epic adds no model call and no key field.

The host already resolves each model from a flag, a variable, the `.env` file, or a
default (`model_settings/host_models.ts`). A settings value wins over all four.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `web_settings/settings_file.ts`, `settings_source.ts`, `model_check.ts` (new) | Parse, reload, save, check | 12 |
| `model_settings/host_models.ts` | The settings source comes first | 12 |
| `team_lead_oversight/oversight_host.ts` | Read the settings at each start. Set the orchestrator model at open | 12, 13 |
| `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts` | `start` takes `model` and `subAgentModel` | 12, 14 |
| `engineer_channels/web_gateway.ts`, `web_page_state.ts`, `web_page_host.ts` | `POST /api/settings` and `settings` in the state | 12 |
| `web_page/settings_pane.js` (new), `index.html`, `page_view.js`, `page_style.css` | The tab | 12 to 14 |
| `web_settings/repo_list.ts` (new) | Refuse an unlisted repo | 13 |
| `coding_harness/pi/sub_agents/` (new), `pi_harness.ts`, `coding_harness.ts` | Agent files for one model | 14 |
| `secret_sharing/team_lead_launch.ts`, `team_lead_launch.sh` | A launch writes more files | 14 |
| `test_support/web_page_preview.ts` (new) | The real page on a fake machine | 12 |

## Types & Signatures

```ts
// web_settings/settings_file.ts
export type ModelField = "orchestrator" | "teamLead" | "subAgent";
export type WebSettings = { version: 1; models: Partial<Record<ModelField, string>>; repos: string[] };

// web_settings/settings_source.ts
export type SettingsRead = { settings: WebSettings; error?: string };
export function openSettingsSource(o: { file: string; now(): number }): {
  read(): SettingsRead;
  save(next: WebSettings, author: "engineer"): SettingsChange | null;
  changes(limit: number): SettingsChange[];
};

// web_settings/model_check.ts
export type ModelCheck = (field: ModelField, model: string) => Promise<string | null>;

// web_settings/repo_list.ts
export function assertRepoListed(read: SettingsRead, repo: RepoRef): void;
```

Board slice 27 sets the instructions of the orchestrator at each host start. Slice
12 adds the model to that call.

`settingsOf` refuses an unknown field. A missing file means no setting. A file that
does not load gives no setting and an error, and a save writes nothing. A save
renames a temporary file and adds one change line.

The team lead check runs the model list of the adapter with the model keys only.
The exact provider and id must be there. The orchestrator check accepts `nvidia`,
`openrouter`, or `ollama` with its key.

The orchestrator model applies at the next host start, with `root.configure`. A
restored team lead keeps its saved model.

`assertRepoListed` runs before a secret is read, and before a grant item opens. An
empty list limits nothing. A broken file refuses each repo task.

**Sub agent files.** The Pi adapter returns one agent file for each built-in sub
agent type, with the other files of a start. A launch takes one file today, and
board slice 26 adds the role prompt file. Slice 14 takes as many as the adapter
returns. Each start writes them again, so the record holds `subAgentModel` too.
Each file keeps the prompt mode of its built-in type, so a sub agent still gets no
role prompt of the team lead (board slice 31).

## Slice Decomposition

1. **Slice 12**: settings file, route, tab, model check, and both model paths. It
   needs slice 7 and board slice 27.
2. **Slice 13**: the repo list. It needs slices 2 and 12.
3. **Slice 14**: the sub agent default. It needs slice 12 and board slice 26.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 12 | `web_settings/settings_source.test.ts`, `model_check.test.ts`, `oversight_host_settings.test.ts`, `web_gateway_settings.test.ts`, `web_page/settings_pane.test.ts` | Parse, reload, refusals, one model in the command, a restored lead keeps its model, the typed text stays |
| 13 | `web_settings/repo_list.test.ts`, `oversight_host_repo_list.test.ts` | Refusal with no start and no item, case, empty list, broken file |
| 14 | `secret_sharing/team_lead_launch_sub_agents.test.ts` | The real script writes each file, and follows no link. A sub agent gets no role prompt |

Two live checks remain for the studio: the model of a new team lead, and the model
of a real sub agent.

## Risks & Open Questions

- A list through ssh can take longer than the page waits for a request today.
- The Ollama list may not hold ids with a tag. Nobody has checked this.
- A copy of a built-in sub agent prompt can fall behind the package.
- A file in the work folder, or a workflow script, can name another model.
- The chief orchestrator design adds a count to the same file. `settingsOf` then
  needs that field.
