# Rubric: Slice 17 — One config file sets the models, and the page edits it

Feature: openrig-borrowings
Epic: openrig-borrowings/E4
Slice goal: You save a model on the Settings tab, it goes to the config file, and the next new team lead runs on it. A second host that starts with a copy of the file shows the same values. An unlisted model or an unknown field is refused with the cause.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host && uv run pytest tests/tools -q`

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/`.

## Criteria

### C1 — A saved model reaches the next new team lead
**Must be true:** A save writes the file, and the next new team lead runs on that model with no host restart. A restored team lead keeps its saved model. The order is config file, flag, variable, `.env`, default.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- oversight_host_config host_models`
- `GET /api/state` shows each value with its source under `settings`.
**Scoring:**
- 1.0 — each part holds, with a case for each source
- 0.5 — a source has no case
- 0.0 — the next team lead uses the old model

### C2 — A bad save writes nothing [CRITICAL]
**Must be true:** An unlisted model, an unknown field, a wrong type, and a changed file each leave the file byte for byte. A changed file gives 409. The cause is returned, and no change line is added.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- web_gateway_settings config_source model_check`
- The model list must hold the exact id. An orchestrator provider with no key is refused.
**Scoring:**
- 1.0 — all four cases hold and are tested
- 0.5 — one case has no test
- 0.0 — a refused save changes the file

### C3 — Only the engineer and the web gateway can write the file [CRITICAL]
**Must be true:** A request with no page token writes nothing. The host refuses a config path inside the jobs folder or the repos folder, also through a link or `..`. No model tool writes the file. The model list check gets no vault secret.
**Evidence to check:**
- Run the gateway and start tests with each of these attacks.
- List the orchestrator tools. None takes a config value.
- Read the environment of the model list command in the test.
**Scoring:**
- 1.0 — each attack fails and is tested
- 0.5 — the link path or the environment is not tried
- 0.0 — one attack succeeds

### C4 — The file is read and kept with care
**Must be true:** A bad hand edit gives no value and a shown cause. A `--config` file that does not exist stops the start. A missing default file sets nothing. A save keeps comments and adds one change line with time, author, and fields.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- config_file config_source`
**Scoring:**
- 1.0 — each part holds
- 0.5 — comments or the change line are missing
- 0.0 — a bad file gives values, or a save loses text of the file

### C5 — One copy of the file works on two hosts
**Must be true:** Two hosts with two stores and one copy of the file show the same values. The orchestrator model applies at the next host start only.
**Evidence to check:**
- Run the two host case and the orchestrator model case.
**Scoring:**
- 1.0 — both hold
- 0.5 — one has no test
- 0.0 — the values differ

### C6 — The deploy script keeps the file of the studio
**Must be true:** `deploy.sh --config <file>` copies the file. A deploy with no flag changes no config file on the studio. `yaml` is a direct dependency of the host.
**Evidence to check:**
- `cd priority-dev && uv run pytest tests/tools/test_studio_deploy.py -q`
- Read `priority-dev/hosts/durable/package.json`.
**Scoring:**
- 1.0 — both deploy cases are tested
- 0.5 — only the copy case
- 0.0 — a plain deploy replaces the file

### C7 — The Settings tab works in a browser
**Must be true:** The tab edits the three models, shows the source line, and shows "Not saved yet" then "Saved.". A refused save keeps the typed values. A bad file makes Save inert. No key field exists.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts`. Open the tab with the ChromeDevTools MCP tools.
- Save a good model, then an unlisted one, then save over a changed file. Read the console.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- settings_pane`.
**Scoring:**
- 1.0 — each state shows in the browser with no console error
- 0.5 — only the component test shows them
- 0.0 — the tab cannot save

### C8 — The live run shows it
**Must be true:** On the studio, a model saved on the page is the model of the next real team lead.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-17-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-17-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output names the model of the new team lead
- 0.5 — the save is shown but not the team lead
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass. A host with no config file resolves each model as before.
- A new module or edge is in `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- Files outside this scope stay unchanged, apart from tests and test support: `host_config/`, `model_settings/`, `team_lead_oversight/`, `stop_delivery/`, `engineer_channels/`, `package.json` files and the lockfile, `priority-dev/tools/machines/lightning_studio/deploy.sh`.

## Out of scope — do not penalise

- The repo list on the page and its check (slice 18)
- The effect of the sub agent model (slice 19)
- The `limits` part (`chief-orchestrator`)
- The Day report tab (slice 23)
