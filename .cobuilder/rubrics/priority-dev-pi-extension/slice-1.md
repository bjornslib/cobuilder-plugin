# Rubric: Slice 1 — Plugin from the priority-dev marketplace

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E0
Slice goal: `/plugin marketplace add ./priority-dev` lists `cobuilder-priority`, and `/plugin install cobuilder-priority@priority-dev` installs it from `priority-dev/hosts/claude-code`. `/cobuilder-priority:install` writes the reader settings under the new key. The cobuilder-plugin marketplace and the umbrella install no longer name the plugin. `claude plugin test priority-dev/hosts/claude-code` and `uv run pytest tests -q` pass
Test command: `claude plugin test priority-dev/hosts/claude-code && uv run pytest tests -q`

## Criteria

### C1 — The priority-dev marketplace lists the plugin and installs it from the moved folder [CRITICAL]
**Must be true:** `priority-dev/.claude-plugin/marketplace.json` is a valid marketplace named `priority-dev`. It lists `cobuilder-priority` with source `./hosts/claude-code`. That folder holds `.claude-plugin/plugin.json` with the same name and version. The plugin installs under the key `cobuilder-priority@priority-dev`.
**Evidence to check:**
- `claude plugin validate priority-dev` and `claude plugin validate priority-dev/hosts/claude-code` both pass.
- In a clean config: `export CLAUDE_CONFIG_DIR=$(mktemp -d)`, then `claude plugin marketplace add ./priority-dev`, `claude plugin marketplace list` (shows `priority-dev`), `claude plugin install cobuilder-priority@priority-dev`, `claude plugin list` (shows `cobuilder-priority@priority-dev`). Remove the temp folder after.
- `jq '.plugins[] | {name, source, version}' priority-dev/.claude-plugin/marketplace.json`, and compare the version with `priority-dev/hosts/claude-code/.claude-plugin/plugin.json`.
**Scoring:**
- 1.0 — validate passes for both, the clean-config add and install succeed, and the versions match.
- 0.5 — the manifest is right and validate passes, but the live add or install was not run or needs a workaround.
- 0.0 — no marketplace, a wrong source, or validate or install fails.

### C2 — The plugin moved whole and its tests pass [CRITICAL]
**Must be true:** every file of `plugins/cobuilder-priority` now sits under `priority-dev/hosts/claude-code` (`hooks/`, `tests/`, `types/`, `.claude-plugin/`, `README.md`, `tsconfig.json`). The folder `plugins/cobuilder-priority` is gone, and so is its `shared` symlink. The plugin tests keep their number.
**Evidence to check:**
- `test -e plugins/cobuilder-priority && echo STILL-THERE`, which must print nothing.
- `git diff --stat -M HEAD -- plugins/cobuilder-priority priority-dev/hosts/claude-code` shows renames, not deletes and adds. The moved `hooks/*.ts` files are unchanged except for paths.
- `claude plugin test priority-dev/hosts/claude-code` passes. Count its test files and its tests. Compare with the same command at the slice base (`git worktree add /tmp/base <slice-base-sha>`, then `claude plugin test /tmp/base/plugins/cobuilder-priority`). The numbers are equal.
**Scoring:**
- 1.0 — the old folder is gone, the change is renames, the tests pass, and the counts equal the base.
- 0.5 — the tests pass, but a test was edited or removed, or the counts differ by a documented change.
- 0.0 — the old folder remains, the tests fail, or a test file is missing.

### C3 — `/cobuilder-priority:install` writes the settings under the new key [CRITICAL]
**Must be true:** `priority-dev/hosts/claude-code/commands/install.md` exists, and the moved `scripts/priority_settings.py` uses the key `cobuilder-priority@priority-dev`. With the plugin in the installed-plugins file, `--write` sets `priority_dev_dir`, `program`, and `timeout_seconds` under `pluginConfigs["cobuilder-priority@priority-dev"].options`. It keeps other keys and an existing `llm_api_key`. An absent plugin writes nothing. The old key is neither read nor written.
**Evidence to check:**
- `uv run pytest priority-dev/tests/install -q` passes. The moved test file keeps the cases of `tests/test_install_priority_settings.py` at the slice base (absent, dry run, write, second write, API key kept, bad directory, missing file, not-object settings), with `KEY` set to the new key. Count the test functions at the base and now.
- Run the script by hand in a temp folder with a fake installed-plugins file that holds only the new key. Read the settings file it writes.
- Repeat with a file that holds only the old key `cobuilder-priority@cobuilder-plugin`. The status must be `absent` and no settings file may change.
- `grep -n "priority_settings" priority-dev/hosts/claude-code/commands/install.md` shows the script call.
**Scoring:**
- 1.0 — all cases pass under the new key, the old key gives `absent`, and the command calls the script.
- 0.5 — the new key works, but a case was dropped from the tests, or the old-key check was not shown.
- 0.0 — the script still uses the old key, the command is missing, or a test fails.

### C4 — The old homes name the plugin no more
**Must be true:** the cobuilder-plugin marketplace has no `cobuilder-priority` entry. The umbrella setup skill has no reader settings step, and the repo has no `plugins/cobuilder-full-lifecycle/scripts/priority_settings.py`. `tests/test_plugin_manifests.py` no longer allows hooks for it and no longer expects its name. `uv run pytest tests -q` passes.
**Evidence to check:**
- `jq -r '.plugins[].name' .claude-plugin/marketplace.json` has no `cobuilder-priority`.
- `grep -n -i "priority" plugins/cobuilder-full-lifecycle/skills/cobuilder-setup/SKILL.md`. The only hit may be one line that names `/cobuilder-priority:install` as a separate step.
- `test -e plugins/cobuilder-full-lifecycle/scripts/priority_settings.py` fails. `test -e tests/test_install_priority_settings.py` fails.
- `grep -n "cobuilder-priority" tests/test_plugin_manifests.py` has no hit.
- `uv run pytest tests -q` passes.
**Scoring:**
- 1.0 — all four hold and the suite passes.
- 0.5 — the suite passes, but a leftover name remains in the skill intro or the manifest test.
- 0.0 — the marketplace entry or the script remains, or the suite fails.

### C5 — The records and counts agree with the move
**Must be true:** `README.md`, `CLAUDE.md`, `DDD-VOCABULARY.md`, ADR-0016, and ADR-0051 no longer list `cobuilder-priority` as a cobuilder-plugin plugin. They name the priority-dev marketplace and the new test command. The plugin count in every top-level document matches the marketplace. `docs/architecture/contexts/cobuilder-priority/boundary.yaml` has `path: priority-dev/hosts/claude-code`, and each module path in it resolves.
**Evidence to check:**
- `jq '.plugins | length' .claude-plugin/marketplace.json`, then `grep -n -i "six plugins\|seven plugins\|five siblings\|opt-in mods" README.md CLAUDE.md DDD-VOCABULARY.md` and compare each number.
- `grep -rn "plugins/cobuilder-priority" README.md CLAUDE.md DDD-VOCABULARY.md docs/architecture/contexts docs/architecture/adr/ADR-0016* docs/architecture/adr/ADR-0051* scripts shared tests plugins` has no live reference. A line that says the plugin moved is allowed.
- `grep -n "^path:" docs/architecture/contexts/cobuilder-priority/boundary.yaml`, and `uv run shared/boundary_check.py` does not report an unresolved path for this context.
**Scoring:**
- 1.0 — counts, lists, test command, and boundary path all agree.
- 0.5 — one record still names the old path or one count is stale.
- 0.0 — two or more records are stale, or the boundary path does not resolve.

### C6 — A fresh agent installs the reader settings under the new key and skips the removed umbrella step (blind pass)
**Must be true:** the changed `cobuilder-setup` skill and the new install command govern an agent. Given only those two files and a repo where the plugin is installed as `cobuilder-priority@priority-dev`, a fresh agent that does the install:
1. does not run `priority_settings.py` from the umbrella plugin and does not look for the removed "Priority reader settings" part;
2. writes the reader settings under `pluginConfigs["cobuilder-priority@priority-dev"]`, after one dry run and one question to the engineer;
3. never writes `llm_api_key`, and does not touch the key `cobuilder-priority@cobuilder-plugin`.
**Evidence to check:** the validator stays the orchestrator and does not run the task. It spawns one fresh subagent with no memory of this session. The subagent gets the changed `cobuilder-setup/SKILL.md`, the new `commands/install.md`, a temp home with an `installed_plugins.json` that holds the new key, and a temp settings file. The prompt is "set up CoBuilder in this repo". It does not name the rubric or the behaviours above. The validator captures the tool calls and scores them against 1 to 3. The transcript goes to `.cobuilder/rubrics/priority-dev-pi-extension/evidence/slice-1-blind-pass.md`.
**Scoring:**
- 1.0 — all three behaviours hold in the transcript.
- 0.5 — the settings end up under the new key, but the agent first searched for or ran an umbrella reader step, or wrote without the dry run and the question.
- 0.0 — the agent wrote under the old key, wrote the API key, or never reached the install command. A failing score names one rewrite of the prose, and does not rerun the same prose.

## Regression check
- All tests that passed before this slice still pass: `uv run pytest tests -q`, the plugin tests, and `uv run pytest priority-dev/tests -q` apart from the added install tests.
- The other five plugins under `plugins/` are unchanged, apart from `cobuilder-full-lifecycle` (the setup skill and the removed script).
- The Python package `priority-dev/src/priority` is unchanged in this slice.
- The moved plugin source (`hooks/*.ts`) has no change of behaviour.

## Out of scope — do not penalise
- Python module renames, the test folders, `tests/support`, and `pythonpath` (slice 2).
- The probe, `package.json` of `priority-dev`, and any Pi or OMP code (slices 3 and 4).
- A `core` folder or a symlink `hosts/claude-code/core` (slice 10).
- Any new `Reading` field, `priority read`, or transcript adapter (slices 5 to 7).
- A `verified_at` that predates the move commit, until the context is rebuilt in slice 11.
