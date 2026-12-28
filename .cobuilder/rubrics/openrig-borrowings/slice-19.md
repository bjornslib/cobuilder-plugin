# Rubric: Slice 19 — New team leads start their sub agents on your default model

Feature: openrig-borrowings
Epic: openrig-borrowings/E4
Slice goal: A built-in sub agent of a new team lead runs on the sub agent model of the config file, unless a work folder file names another. It gets no role prompt of the team lead.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — The launch writes the agent files and follows no link [CRITICAL]
**Must be true:** The team lead puts links where the agent folder and each agent file go. A restart writes nothing outside its job folder.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- team_lead_launch_sub_agents`
- The test runs the real launch script. Each link target keeps its bytes.
**Scoring:**
- 1.0 — file links and folder links change nothing outside
- 0.5 — only one kind of link is tried
- 0.0 — a target changes

### C2 — Each built-in sub agent gets the model
**Must be true:** The adapter gives one file for each built-in type. Each file names the sub agent model and keeps the prompt mode of its type.
**Evidence to check:**
- Run the launch test. Compare the written files with the built-in types of the installed package.
**Scoring:**
- 1.0 — each type has a file with both
- 0.5 — a type is missing
- 0.0 — no file names the model

### C3 — A sub agent gets no role prompt of the team lead [CRITICAL]
**Must be true:** No written agent file holds or appends the role prompt of the team lead.
**Evidence to check:**
- Run the role prompt case. Search each written agent file for a marker in the role prompt.
**Scoring:**
- 1.0 — no marker, tested
- 0.5 — holds, untested
- 0.0 — the role prompt reaches a sub agent

### C4 — Unset and work folder cases
**Must be true:** With no sub agent model, the launch writes no agent file. A file under `.pi/agents/` or `.agents/agents/` of the work folder still wins.
**Evidence to check:**
- Run both cases.
**Scoring:**
- 1.0 — both hold
- 0.5 — the work folder file is not tried
- 0.0 — the host overrides the work folder

### C5 — A restart writes the saved model again
**Must be true:** The record holds `subAgentModel`. A restart writes it, also after the config file changed.
**Evidence to check:**
- Run the restart case.
**Scoring:**
- 1.0 — the saved model is written
- 0.5 — the files stay but are not written again
- 0.0 — the new config value reaches an old team lead

### C6 — The Settings field states its limit
**Must be true:** The sub agent field shows its value and source. On a host with no sandbox it is inert with "Needs a host with the sandbox.".
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` and take snapshots with the ChromeDevTools MCP tools.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- settings_pane`.
**Scoring:**
- 1.0 — both states show
- 0.5 — only the component test shows the inert state
- 0.0 — the field is missing

### C7 — The live run shows it
**Must be true:** On the studio, a real sub agent of a new team lead runs on the set model.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-19-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-19-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output names the model of the sub agent
- 0.5 — the files are shown but no sub agent ran
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass, also `coding_harness/no_harness_facts.test.ts`.
- Files outside this scope stay unchanged, apart from tests and test support: `coding_harness/`, `secret_sharing/team_lead_launch.ts` and `.sh`, `stop_delivery/`, `team_lead_registry/`, `engineer_channels/web_page/`.

## Out of scope — do not penalise

- A sub agent model that a work folder file or a workflow script names
- A copy of a built-in prompt that falls behind the package later
