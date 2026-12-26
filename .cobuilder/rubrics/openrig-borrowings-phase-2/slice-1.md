# Rubric: Slice 1: The page sets the models for new sessions

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E7
Slice goal: You save a team lead model on the Settings tab and the next new team lead runs on it. The orchestrator model applies at the next host start. A model that the list does not hold is refused with the cause. A restored team lead keeps its saved model.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use fake ports.

## Criteria

### C1: The next new team lead runs on the saved model [CRITICAL]
**Must be true:** After a save, the next new team lead starts with that provider and model, with no host restart. No model flag of `--pi-arg` overrides it. This holds with a vault and without one. With no saved model, the arguments stay as before.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- stop_delivery/rpc_team_lead_route_models`.
- Read the test. It must compare the argument list of the started process with a launch and without one.
**Scoring:**
- 1.0: both start paths pass exactly one provider and one model, and the flags of `--pi-arg` are gone
- 0.5: only one start path is covered, or an old flag stays in the list
- 0.0: the team lead starts on another model

### C2: Only the web page with its token writes the settings [CRITICAL]
**Must be true:** `POST /api/settings` with no token or a wrong token gets 401 and writes nothing. No orchestrator tool, team lead stop, message, or Telegram input changes the settings file. The route refuses an unknown field, such as `policy`, `decider`, `secrets`, or `check`.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway_settings web_settings/settings_source` in `priority-dev/`.
- Run `grep -rn "openSettingsSource\|\.save(" priority-dev/hosts/durable --include=*.ts`. Only the web gateway may call the save.
**Scoring:**
- 1.0: both token refusals and an unknown field are tested with an unchanged file, and no other caller saves
- 0.5: the token is checked, but no test shows the unchanged file, or an unknown field has no test
- 0.0: a save works without the token, a model tool can write the file, or an unknown field is saved

### C3: A refused model saves nothing and says why [CRITICAL]
**Must be true:** The host refuses these values and names the cause:

- an id that the list does not hold exactly, and a partial id is not a match
- a provider with no key
- a team lead machine that does not answer
- an orchestrator provider other than `nvidia`, `openrouter`, or `ollama`, or one with no key

A settings file that does not load is not overwritten.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- web_settings/model_check`.
- Read the refused save case in `engineer_channels/web_gateway_settings.test.ts`. Compare the bytes of the file before and after.
**Scoring:**
- 1.0: each case is refused with its cause, and the file is unchanged
- 0.5: the refusal works, but one case is missing or the cause is generic
- 0.0: an unlisted model is saved

### C4: The orchestrator model applies at the next start, on an existing store
**Must be true:** A host that opens a store which already holds an orchestrator uses the saved orchestrator model. The running host keeps its model. A file value that fails the check falls back to `--model`, and the log says so. With no file value, `--model` applies, then the default.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_settings`.
- The test must open one store file twice and read the model of the stored conversation or of the model call.
**Scoring:**
- 1.0: the second open uses the new model, and the fallback is tested
- 0.5: the choice of the string is tested, but no test reopens a store
- 0.0: the stored orchestrator keeps the old model

### C5: A restored team lead keeps its saved model
**Must be true:** A team lead starts on model A. The engineer saves model B. After a restart and a steer, that team lead starts on A.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_settings` in `priority-dev/`. Read the test that restores a team lead after a settings change.
**Scoring:**
- 1.0: the argument list of the restored process holds A only
- 0.5: the saved state holds A, but no test reads the restored process
- 0.0: the restored team lead starts on B

### C6: The file, the reload, and the change log
**Must be true:** The file is `<store>.settings.json`. A hand edit applies with no restart. A save writes by rename and adds one line with the time, the author, and the changed fields. A save with no change, or a refused save, adds no line. A host with no file creates none until a save.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- web_settings/settings_source`.
**Scoring:**
- 1.0: each sentence of the claim has a passing assertion
- 0.5: reload or the change log is not tested
- 0.0: a save loses fields, or writes no line

### C7: No key value leaves the host
**Must be true:** No model key value appears in the settings file, the change log, a response, `GET /api/state`, or the host output. A cause that quotes process output passes through redaction. The page has no field for a key.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway_settings` in `priority-dev/`. Read the test that uses a placeholder key and searches each output for it.
- A file assertion: `engineer_channels/web_page/index.html` and `settings_pane.js` hold no key or password input.
**Scoring:**
- 1.0: a test searches the outputs, and the page takes no key
- 0.5: no key shows, but no test checks it
- 0.0: a key value appears anywhere

### C8: The Settings tab works in a real browser
**Must be true:** The tab shows the orchestrator and team lead models, says when each applies, and shows the changes. Text that you type survives at least two polls of the page. A refused save shows the cause beside the form. A good save shows in the change list. A slow save does not report a failure after 10 seconds.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` and open the URL with the ChromeDevTools tools.
- Type a model, wait five seconds, and take a snapshot. Save a listed model, then an unlisted one. Read the console messages.
- Resize to 390 pixels wide and take a screenshot of the form. The page has no phone layout, so score the form only.
**Scoring:**
- 1.0: all behaviours show, with no console error, and the form wraps inside its own width
- 0.5: the save works, but the text is lost, the cause is hidden, or a field of the form is cut off
- 0.0: the tab does not render or does not save

### C9: The live claim is honest
**Must be true:** `web_settings/live-run-record.md` quotes a `get_state` answer of a new team lead on the real machine with the saved model. If the run did not happen, the record says so and why.
**Evidence to check:**
- Read `priority-dev/hosts/durable/web_settings/live-run-record.md`.
**Scoring:**
- 1.0: the record quotes the answer, the commit, and the Pi version
- 0.5: the record states that the run did not happen and why
- 0.0: no record, or a claim with no quoted output

## Regression check
- All tests that passed before this slice must still pass. Run the test command.
- Changes stay in `priority-dev/hosts/durable/`. The policy file, the steer gate, and the grant rule stay as they were.

## Out of scope: do not penalise
- The repo list on the page and its check (slice 2)
- The sub agent model (slice 3)
- The team file (slices 14 and 15)
- A change of the orchestrator model in a running host
- The inspector model on the page
- The cleanup of inspector folders under `/tmp`
