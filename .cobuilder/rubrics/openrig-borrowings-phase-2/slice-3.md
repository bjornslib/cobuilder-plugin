# Rubric: Slice 3: New team leads start their sub agents on your default model

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E7
Slice goal: A built-in sub agent of a new sandboxed team lead runs on your model, unless a work folder file or a workflow script names another.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The launch test runs the real bash script, so run it on Linux.

## Criteria

### C1: A new team lead gets the model for each built-in sub agent type [CRITICAL]
**Must be true:** With a sub agent model set, the agent folder of a new sandboxed team lead holds `agents/general-purpose.md`, `agents/Explore.md`, and `agents/Plan.md`. Each parses as front matter and names exactly that model. An id with a colon or a slash stays whole.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- secret_sharing/team_lead_launch_sub_agents`.
- Read the test. It must run the real launch script and parse the files with `parseFrontmatter` of `@earendil-works/pi-coding-agent`.
**Scoring:**
- 1.0: the three files exist after a real script run, and each parses with the exact model
- 0.5: the file text is checked, but the script never ran
- 0.0: a file is missing, or the model is wrong

### C2: The built-in limits stay [CRITICAL]
**Must be true:** `Explore` and `Plan` keep only the tools `read`, `bash`, `grep`, `find`, and `ls`, and their read-only prompt replaces the parent prompt. `general-purpose` keeps all tools, appends to the parent prompt, and can still start sub agents.
**Evidence to check:**
- A file assertion: each file in `priority-dev/hosts/durable/secret_sharing/sub_agents/` matches `src/default-agents.ts` of `@tintinweb/pi-subagents` 0.27.0.
- Run `npm test --workspace=priority-dev-durable-host -- secret_sharing/team_lead_launch_sub_agents` in `priority-dev/`. Read the assertions on the front matter keys.
**Scoring:**
- 1.0: tools, prompt mode, prompt text, and nesting match the package, and a test pins them
- 0.5: the tools match, but the prompt is cut or no test pins them
- 0.0: a read-only type gains a write tool or loses its prompt

### C3: The files go only to the folder of the new team lead [CRITICAL]
**Must be true:** The launch changes no file in the agent template, the work folder, or the home folder of the machine. An inspector gets none. No secret value or key value is in a file or in the argument list.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- secret_sharing/team_lead_launch_sub_agents` in `priority-dev/`. It must list the template, the work folder, and the home folder before and after.
- Read the same test file for the search of the files and the arguments for vault values and key values.
**Scoring:**
- 1.0: all the folders are unchanged, and no value is found
- 0.5: the placement is right, but the template or the values are not checked
- 0.0: a file lands in the template or the work folder, or a value leaks

### C4: A work folder file still wins
**Must be true:** An agent file in `.pi/agents/` or `.agents/agents/` of the work folder stays as it was. The host files sit in the global agent folder, which the package ranks below the work folder.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- secret_sharing/team_lead_launch_sub_agents` in `priority-dev/`. Read the case with a file in the work folder.
- A file assertion in the same test: the written files sit in `agents/` under `PI_CODING_AGENT_DIR`.
**Scoring:**
- 1.0: the work file is byte for byte unchanged, and the host files sit in the global folder
- 0.5: the path is right, but no test holds a work file
- 0.0: the host overwrites or outranks the work file

### C5: Only new team leads change, and no setting writes no file
**Must be true:** With no sub agent model, the launch writes no agent file. A restart or a restore keeps the files that the team lead started with, even after you change the setting.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- secret_sharing/team_lead_launch_sub_agents` in `priority-dev/`. Read the case that starts twice with two models, and the case with none.
**Scoring:**
- 1.0: both cases hold on a real script run
- 0.5: one case holds
- 0.0: a restart rewrites the files, or files appear with no setting

### C6: A model that cannot work is refused
**Must be true:** The save refuses a sub agent model that the list of the team lead machine does not hold exactly. It refuses any sub agent model on a host with no sandbox. Each refusal names the cause and saves nothing.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway_settings web_settings/model_check`.
**Scoring:**
- 1.0: both refusals are tested with an unchanged file
- 0.5: one refusal is missing or gives no cause
- 0.0: either value is saved

### C7: The field works in a real browser
**Must be true:** The Settings tab shows a sub agent model field. It says that the value is a default, and that a file in the work folder wins. A refusal shows the cause.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` and open the URL with the ChromeDevTools tools.
- Save a listed model and an unlisted one. Reload. Take a snapshot and read the console messages.
**Scoring:**
- 1.0: the value persists, both notes show, and the console holds no error
- 0.5: the field saves, but a note or the cause is missing
- 0.0: the field does not render or does not save

### C8: The live claim is honest
**Must be true:** `web_settings/live-run-record.md` quotes a real sub agent run on the team lead machine and the model that it used. If the run did not happen, the record says so and why.
**Evidence to check:**
- Read `priority-dev/hosts/durable/web_settings/live-run-record.md`, the sub agent section.
**Scoring:**
- 1.0: the record quotes the model of the sub agent and the package version on the machine
- 0.5: the record states that the run did not happen and why
- 0.0: no section, or a claim with no quoted output

## Regression check
- All tests that passed before this slice must still pass. The launch, sandbox, and repo git tests are included.
- The environment that a team lead sees, and its bind folders, stay as before.

## Out of scope: do not penalise
- A force of the model over a work folder file, a workflow script, or a new sub agent type
- A sub agent model on a host with no sandbox
- A change of the model of a team lead that already started
- Keeping the copied prompts up to date with a later package version
