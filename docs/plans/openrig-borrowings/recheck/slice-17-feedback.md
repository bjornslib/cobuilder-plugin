## Validation Result — FAIL
Slice: 17  |  Attempt: 1  |  Score: 0.81

Base: `be079408` (merge-base with `wip/openrig-s12`). Paths start at `priority-dev/hosts/durable/`.

### Per-criterion results
- [PASS] C1 A saved model reaches the next new team lead  score: 1.0
  Evidence: `web_gateway_settings.test.ts` "writes the value to the file, and the next new team lead runs on it"; `oversight_host_config.test.ts` reads the file again at each start; `host_models.test.ts` has a case for each of the five sources; `rpc_team_lead_route_config_model.test.ts` keeps the model at a restart. The state gives each value with its source (`web_settings.ts` `settingsState`). Breaks of the source order, the start option, and the route each failed 2 tests.
- [PASS] C2 A bad save writes nothing [CRITICAL]  score: 1.0
  Evidence: `web_gateway_settings.test.ts` covers an unlisted model for each field, unknown fields, a wrong type, and 409 for a changed file, each with the file byte for byte. `config_source.test.ts` shows no change line for a changed or bad file. `model_check.test.ts` refuses near ids and an orchestrator provider with no key. In the browser, `cmp` showed the same bytes after an unlisted model, a changed file, and a bad file. Breaks of the hash check, bad-file check, model check, body schema, and key check each failed a test.
- [PASS] C3 Only the engineer and the web gateway can write the file [CRITICAL]  score: 1.0
  Evidence: a wrong token gives 401 and the file stays (test); a request with no token gave 401 (curl). `web_page_host_config.test.ts` refuses the jobs folder, the repos folder, `..`, a link, and the default file inside the jobs folder. Only `web_settings.ts` calls `save`; the tools of `oversight_tools.ts` take no config value. The model list runs with `names: []`, and a break that added a vault name failed 2 tests.
- [PARTIAL] C4 The file is read and kept with care  score: 0.5
  Evidence: a bad file gives no value and its cause, a missing `--config` file stops the start, a missing default file sets nothing, and each save adds one line with time, author, and fields. Comments beside set values stay.
  Gap: a save deletes comments under an empty `models:` key. The file `models:\n  # orchestrator: openrouter/x/y\n  # team_lead: openrouter/x/z\n` lost both comment lines after a save on the real page. `models: # note` loses the note too. Cause: `config_source.ts` `editedText` replaces a `models` node that is no map. No test has this case. Clearing the last model also deletes each comment under `models`.
- [PASS] C5 One copy of the file works on two hosts  score: 1.0
  Evidence: `web_gateway_settings.test.ts` and `config_source.test.ts` "on a second host with a copy of the file"; `oversight_host_config.test.ts` "is set at open, also on the root of an older store". A probe on the real `web_page_host.ts` saved a new orchestrator model, and the next requests of that run still used the old one.
  Gap: no committed test shows that a running host keeps the old orchestrator model.
- [PASS] C6 The deploy script keeps the file of the studio  score: 1.0
  Evidence: `test_studio_deploy.py` tests the copy (with and without an old file), a deploy with no flag, and a missing file. All pass. `package.json:15` holds `"yaml": "2.9.0"`.
- [PASS] C7 The Settings tab works in a browser  score: 1.0
  Evidence: real Chrome (agent-browser, pointer and keyboard input) on `web_page_preview.ts`, not the ChromeDevTools MCP tools. Seen: "Not saved yet", then "Saved." and a new Changes row; an unlisted model gives its cause at the field and keeps the typed text; a changed file gives "Not saved. The config file changed since the page read it.", fills the untouched field, keeps the typed one, and the next save works; a bad file shows its cause and Save is disabled. The page has three text inputs and no key field. The console and page error lists were empty. Screenshots: `/tmp/e2e/s17v-1.png` to `s17v-7.png`.
  Gap: see guidance 3, the "In use" line of the orchestrator.
- [FAIL] C8 The live run shows it  score: 0.0
  Evidence: `docs/plans/openrig-borrowings/live/slice-17-record.md` does not exist.
  Gap: no studio run with a real team lead is recorded.

Overall: 6.5 / 8 = 0.81. Without C8 the score cannot reach 0.90, whatever C4 scores.

The united config reader: a file with `repo_access` (three repos, two with secrets), `repos`, three kinds of comments, and `models` was saved from the real page. Each repo, secret name, comment, and other model stayed. Only layout changed: `[ A, B ]` padding, and the comment of `repos:` moved to its own line. A probe of 9 file forms with 3 saves each (CRLF, byte order mark, flow map, aliases, quoted keys, and others) kept `repo_access` and `repos` in all 27. The only loss is the comment loss of C4.

### Regression check
- Whole durable suite: 200 files passed, 1 skipped; 2246 tests passed, 2 skipped. No failure.
- `tests/tools/test_studio_deploy.py` hits its own limits (30 s, 10 s) on this Mac: 1 of 12 failed in one run and 3 other ones in the next. The base version also times out (1 of 2 tried). In a scratch copy with longer limits, the 6 tests selected passed, with each test that had failed except `test_replaces_old_sources_and_deletes_nothing_on_the_studio`, which passed in the first run. I read this as a slow machine, not a fault of the slice.
- The other files of `tests/tools` did not give a clean run on this Mac: 62 passed and 14 failed before my limit of 900 s, so the run did not finish. I did not find the cause. On the base, 7 of the first 19 of these tests fail too. The slice changes only `deploy.sh`, and no test outside `test_studio_deploy.py` names it, so I count no regression. Run `tests/tools` once on an idle machine.
- False pass check: GREEN (`46735220`) changed no test. It added only the planned `test_support/web_page_preview.ts`. The slice skips no test. 18 deliberate breaks in a scratch copy each failed at least one test.
- `boundary.yaml` holds each new module.

### Actionable guidance for the next attempt
1. C8: run it on the studio. Save a listed model on the page, start a real team lead, and write `docs/plans/openrig-borrowings/live/slice-17-record.md` with the command, the output that names the model of that team lead, and the times. Put no key or token in it.
2. C4: in `host_config/config_source.ts` `editedText`, keep the comments of a `models` key with no value (copy the comment fields of the null node to the new map, or insert the lines another way). Decide what happens to comments when the last model is cleared. RED adds a test to `config_source.test.ts` with commented-out models under `models:`.
3. Not scored: after a save of the orchestrator model, the page says "In use: <new model>, from the config file", but the running host uses the old one until its next start. `web_settings.ts` `settingsState` should give the model of the running host for the orchestrator, or the line should say "from the next start". The bad-file case has the same fault.
4. Not scored: `replaceFile` makes a new file with the default mode, so a config file of mode 600 becomes 644. Keep the mode of the old file.
## Validation Result — FAIL
Slice: 17  |  Attempt: 2  |  Score: 0.75

Base: `745fb88c` (merge-base with `design/openrig-borrowings`). Head: `44421df4`. Paths start at `priority-dev/hosts/durable/`.

With a good live record (C8 = 1.0) and no other change, the score is 0.875, still FAIL. With that record and the alias defect fixed, the score is 1.0.

### Per-criterion results
- [PASS] C1 A saved model reaches the next new team lead  score: 1.0
  Evidence: the folder runs pass (`oversight_host_config`, `host_models`, `web_gateway_settings`, `rpc_team_lead_route_config_model`). In real Chrome, a saved sub agent and team lead model reached the file, and the state gave each value with its source. A save of the orchestrator said "from the next host start".
- [PARTIAL] C2 A bad save writes nothing [CRITICAL]  score: 0.5
  Evidence: the four direct cases hold. In the browser, `cmp` showed the same bytes after `openrouter/no/such` and after a hand edit. Breaks of the hash check and of the change line each failed a test.
  Gap: a save writes a model that no list holds, or that the orchestrator cannot use, into a second field. File `models:\n  orchestrator: &m openrouter/z-ai/glm-5.4\n  team_lead: *m\n`. A save of `openrouter/other/orch` as orchestrator on the real page said "Saved.", and team lead became `openrouter/other/orch`. No model list of that host holds it, and only the orchestrator key check ran. The other way round, `team_lead: &m openrouter/a/b` with `orchestrator: *m`: a save of team lead `anthropic/claude` gave 200 and set the orchestrator to `anthropic/claude`, which `model_check.ts` refuses for the orchestrator. No test has an alias.
- [PASS] C3 Only the engineer and the web gateway can write the file [CRITICAL]  score: 1.0
  Evidence: `POST /api/settings` with no token gave 401 on the preview host. The path, link, `..`, and environment tests of `host_config/` pass. The fix commit changed no token, path, or tool code.
- [PARTIAL] C4 The file is read and kept with care  score: 0.5
  Evidence: the comment loss of attempt 1 is gone. A fuzz of 20,000 commented files with 60,000 saves (block and flow maps, block scalars, CRLF, tabs, no last newline) lost no comment, kept `repos` and `repo_access`, and gave each asked value. Hand probes with `%YAML`, `---`, `...`, a BOM, a tag, `? key`, and two documents held too. The mode of the file stays over a save.
  Gap: YAML anchors and aliases (`host_config/yaml_edits.ts:39` writes the new value into the anchored node, so each alias follows it).
  (a) A save changes values that the user did not save: `team_lead: &m openrouter/a/b` with `sub_agent: *m`, save team lead `openrouter/c/d`, and sub agent is `openrouter/c/d` too, although the body held `openrouter/a/b` for it.
  (b) The change line then names the wrong fields: `"changed":["teamLead"]` while two or three models changed.
  (c) Clearing the anchored field gives 500 and "Unresolved alias (the anchor must be set before the alias): m", on the real page too. `config_source.ts:93` calls `editedText` outside the `try`. The file stays. The user cannot clear that field on the page.
- [PASS] C5 One copy of the file works on two hosts  score: 1.0
  Evidence: the two host cases of `web_gateway_settings.test.ts` and `config_source.test.ts` pass. `web_page_host_settings.test.ts` "keeps its old orchestrator model after a save, and says so on the page" closes the gap of attempt 1.
- [PASS] C6 The deploy script keeps the file of the studio  score: 1.0
  Evidence: `uv run pytest tests/tools/test_studio_deploy.py -q`: 12 passed. `package.json:15` holds `"yaml": "2.9.0"`.
- [PASS] C7 The Settings tab works in a browser  score: 1.0
  Evidence: real Chrome (agent-browser) on `test_support/web_page_preview.ts`. Seen: "Not saved yet", "Saved.", the source lines, the next-start line, an unlisted model with its cause at the field and the typed text kept, a changed file (409 text, then a good second save), and a bad file with its cause and Save disabled. Three text inputs, no key field. Console and page error lists empty. Screenshots: `/tmp/e2e/s17v2-saved.png`, `s17v2-bad.png`, `s17v2-anchor.png`.
- [FAIL] C8 The live run shows it  score: 0.0
  Evidence: `docs/plans/openrig-borrowings/live/slice-17-record.md` does not exist. OpenRouter has no credit, so nobody makes a model call.

Overall: 6.0 / 8 = 0.75.

### Regression check
- `host_config model_settings engineer_channels team_lead_oversight stop_delivery`: 765 passed, 2 failed, 1 skipped. Both failures are "process 1 did not start" in `rpc_team_lead_route_stop.test.ts`; the file alone gave 5 of 5 passes (busy Mac).
- The 19 caller folders: 109 files passed, 1 skipped; 1110 tests passed, 1 skipped.
- `tests/tools/test_studio_deploy.py`: 12 passed. No whole suite was run (brief: Main runs it on the merged branch).
- False pass check: commit `92ef78e3` changed tests and source together. It removed and relaxed no assertion. With its new tests on the source before it (scratch copy), 23 tests failed. 7 deliberate breaks of `yaml_edits.ts` and `config_source.ts` each failed at least one test.
- `boundary.yaml` holds `config_source.ts`, `yaml_edits.ts`, `model_check.ts`, and `web_settings.ts`.

### Structure

Script: 1 findings, 1 not analysed.

- [dismissed] boundary-edge priority-dev/hosts/durable/stop_delivery/rpc_team_lead_route_config_model.test.ts
  Evidence: rpc_team_lead_route_config_model.test.ts:2 imports `probes/remote_coding/test_support/fake_open_process.ts`
  Reason: only a test imports this shared fake, and no product code gains the edge.

Contract drift: `startOversightHost` sets the model on a root of an older store at each open (intended). `TeamLeadRoute.start` takes optional `model` and `subAgentModel`, and `checkModel` an optional `outcome`, so old callers are safe. `GET /api/state` gains `settings` with an optional `next`. The config file gains `repos` and `models`, and old files still parse.
Cohesion:
  settings_pane.js changes with the Settings tab: fits.
  web_settings.ts changes with the settings API: fits.
  config_source.ts changes with how the file is read and saved: fits.
  yaml_edits.ts changes with how a YAML edit keeps comments, a reason of its own and no split only for size: fits.
  model_check.ts changes with which models a host accepts: fits.
  openrouter_stub.ts and web_page_preview.ts change with test support: fits.
  settings_pane.test.ts, config_source.test.ts, model_check.test.ts, and rpc_team_lead_route_config_model.test.ts change with their subject beside them: fits.
  oversight_host_config.test.ts, web_gateway_settings.test.ts, and web_page_host_settings.test.ts change with the config file behaviour of a host, in `host_config/` as the epic design says: fits.
Dependencies: `host_config` to `coding_harness`, `stop_delivery/model_check.ts`, and `conversation_host/orchestrator_model.ts`, `engineer_channels` to `host_config`, and `config_source.ts` to `yaml_edits.ts`. `boundary.yaml` records them. No rule of `boundary_rules_for_agent` is broken.

### Actionable guidance for the next attempt
1. C4 and C2: a save must change only the fields that it names. In `host_config/yaml_edits.ts` or `config_source.ts` `editModels`, expand each alias that points at an edited or removed node into its own plain value before the edit (also an alias outside `models`), or refuse anchors and aliases that touch `models` in `config_file.ts` `yamlValue`, with a shown cause.
2. Guard it in `config_source.ts` `save`: after the edit, `parseConfig(text)` must give `next.models` and `next.repos`, else write nothing and return the cause. Put `editedText` inside the `try`, so no library error becomes a 500.
3. RED adds cases to `config_source.test.ts`: anchored field changed, anchored field cleared, one anchor with two aliases, and an alias into an orchestrator field from a model that the orchestrator cannot use.
4. C8: when OpenRouter has credit, save a listed model on the page on the studio, start a real team lead, and write `docs/plans/openrig-borrowings/live/slice-17-record.md` with the command, the output that names its model, and the times, with no key or token.
5. Not scored: `replaceFile` renames over a config path that is a symbolic link, so the link becomes a plain file and its target keeps the old text. Resolve the link first (`realpathSync`).
6. Not scored: a CRLF file is written with LF, and comments under an empty `models:` key keep their `\r`, so that file gets mixed line endings.
