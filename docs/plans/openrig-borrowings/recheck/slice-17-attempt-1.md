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

### Structure

Script: 1 findings, 1 not analysed.

- [dismissed] boundary-edge priority-dev/hosts/durable/stop_delivery/rpc_team_lead_route_config_model.test.ts
  Evidence: rpc_team_lead_route_config_model.test.ts:2 imports `probes/remote_coding/test_support/fake_open_process.ts`
  Reason: only a test imports this shared fake, as other tests of the host do, and no product code gains the edge.

Contract drift: `startOversightHost` now sets the model on a root of an older store at each open, as intended. `TeamLeadRoute.start` takes optional `model` and `subAgentModel`, and `checkModel` an optional `outcome`, so old callers are safe. `GET /api/state` gains `settings`. The config file format gains `repos` and `models`, and old files still parse.
Cohesion: `config_source.ts` changes with how the file is saved: fits. `model_check.ts` changes with which models a host accepts: fits. `web_settings.ts` changes with the settings API: fits. `settings_pane.js` changes with the tab: fits. `openrouter_stub.ts` and `web_page_preview.ts` are test support: fits. Each new test file sits beside its subject, except the gateway and host settings tests, which sit in `host_config/` as the epic design says: fits.
Dependencies: `host_config` to `coding_harness`, `stop_delivery/model_check.ts`, and `conversation_host/orchestrator_model.ts`, and `engineer_channels` to `host_config`. `boundary.yaml` records them. No rule of `boundary_rules_for_agent` is broken.

### Actionable guidance for the next attempt
1. C8: run it on the studio. Save a listed model on the page, start a real team lead, and write `docs/plans/openrig-borrowings/live/slice-17-record.md` with the command, the output that names the model of that team lead, and the times. Put no key or token in it.
2. C4: in `host_config/config_source.ts` `editedText`, keep the comments of a `models` key with no value (copy the comment fields of the null node to the new map, or insert the lines another way). Decide what happens to comments when the last model is cleared. RED adds a test to `config_source.test.ts` with commented-out models under `models:`.
3. Not scored: after a save of the orchestrator model, the page says "In use: <new model>, from the config file", but the running host uses the old one until its next start. `web_settings.ts` `settingsState` should give the model of the running host for the orchestrator, or the line should say "from the next start". The bad-file case has the same fault.
4. Not scored: `replaceFile` makes a new file with the default mode, so a config file of mode 600 becomes 644. Keep the mode of the old file.
