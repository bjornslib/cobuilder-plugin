# Rubric: Slice 1 — Plugin from the priority-dev marketplace

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E0
Slice goal: `/plugin marketplace add ./priority-dev` lists `cobuilder-priority`, and `/plugin install cobuilder-priority@priority-dev` installs it from `priority-dev/hosts/claude-code`. `/cobuilder-priority:install` writes the reader settings under the new key. The cobuilder-plugin marketplace and the umbrella install no longer name the plugin. `claude plugin test priority-dev/hosts/claude-code` and `uv run pytest tests -q` pass
Test command: `claude plugin test priority-dev/hosts/claude-code && uv run pytest tests -q`

## Criteria

### C1 — The moved plugin installs and validates from priority-dev [CRITICAL]
**Must be true:** `priority-dev/.claude-plugin/marketplace.json` exists, names `cobuilder-priority` with source `./hosts/claude-code`, and `priority-dev/hosts/claude-code/.claude-plugin/plugin.json` names the same plugin with the same version.
**Evidence to check:**
- `jq -r '.plugins[] | select(.name=="cobuilder-priority") | .source' priority-dev/.claude-plugin/marketplace.json` prints `./hosts/claude-code`.
- `claude plugin validate priority-dev` passes.
- The version in the two manifests is equal: `jq -r .version priority-dev/.claude-plugin/marketplace.json` (via the entry) and `jq -r .version priority-dev/hosts/claude-code/.claude-plugin/plugin.json`.
**Scoring:**
- 1.0 — all three checks hold.
- 0.5 — the marketplace is right but `claude plugin validate` was not run or the version comparison is missing.
- 0.0 — the marketplace is missing, the source is wrong, or validate fails.

### C2 — The plugin moved whole and its tests still pass [CRITICAL]
**Must be true:** `plugins/cobuilder-priority` no longer exists. Its files, including `hooks/`, `tests/`, `types/`, `.claude-plugin/`, `README.md` and `tsconfig.json`, now sit under `priority-dev/hosts/claude-code`. Its `shared` symlink is gone. No `hooks/*.ts` file changed in content except path strings. The plugin tests pass.
**Evidence to check:**
- `test -d plugins/cobuilder-priority` fails.
- `claude plugin test priority-dev/hosts/claude-code` passes (165 tests across 21 files).
- `git diff --stat -M c7cfac96 -- plugins/cobuilder-priority priority-dev/hosts/claude-code` shows renames, not delete/add pairs.
- `git diff c7cfac96 -- 'priority-dev/hosts/claude-code/hooks/*.ts'` shows only path-string changes.
**Scoring:**
- 1.0 — the old folder is gone, the tests pass, and no hook logic changed.
- 0.5 — the tests pass but one file was edited beyond paths, or the shared symlink remains.
- 0.0 — the old folder remains or the tests fail.

### C3 — The install command writes settings under the new key [CRITICAL]
**Must be true:** `priority-dev/hosts/claude-code/commands/install.md` exists and calls `scripts/priority_settings.py` in the same plugin. The script writes `pluginConfigs["cobuilder-priority@priority-dev"].options` with `priority_dev_dir`, `program`, and `timeout_seconds`. It keeps other keys and an existing `llm_api_key`, does nothing when the plugin is absent, and never reads or writes the old key `cobuilder-priority@cobuilder-plugin`.
**Evidence to check:**
- `uv run --project priority-dev pytest priority-dev/tests/install -q` passes (17 tests).
- `rg -n 'priority_settings' priority-dev/hosts/claude-code/commands/install.md` shows the call.
- Run the script in a temp folder with a fake `installed_plugins.json` that holds only `cobuilder-priority@cobuilder-plugin`; the result must be `absent` and no settings file may change.
**Scoring:**
- 1.0 — the 17 tests pass and the old-key probe shows `absent`.
- 0.5 — the tests pass but the old-key probe was not run.
- 0.0 — the command is missing, the tests fail, or the old key still enables a write.

### C4 — The old homes no longer own the plugin
**Must be true:** the root `.claude-plugin/marketplace.json` has no `cobuilder-priority` entry; `plugins/cobuilder-full-lifecycle/scripts/priority_settings.py` is gone; the umbrella setup skill hands over to `/cobuilder-priority:install` instead of writing the settings itself; `tests/test_install_priority_settings.py` is gone from the repo tests dir; and the root repo suite passes.
**Evidence to check:**
- `jq -r '.plugins[].name' .claude-plugin/marketplace.json` does not list `cobuilder-priority`.
- `test -e plugins/cobuilder-full-lifecycle/scripts/priority_settings.py` fails.
- `rg -n 'priority_settings' plugins/cobuilder-full-lifecycle/skills/cobuilder-setup/SKILL.md` prints nothing; `rg -n '/cobuilder-priority:install' plugins/cobuilder-full-lifecycle/skills/cobuilder-setup/SKILL.md` prints the hand-off.
- `uv run pytest tests -q` passes.
**Scoring:**
- 1.0 — all four hold.
- 0.5 — the suite passes but a leftover reference remains in prose outside the hand-off.
- 0.0 — an entry or script remains, or the suite fails.

### C5 — The docs and boundary records match the move
**Must be true:** `README.md`, `CLAUDE.md`, `DDD-VOCABULARY.md`, ADR-0016 and ADR-0051 no longer count `cobuilder-priority` as a plugin of cobuilder-plugin and name the priority-dev marketplace. `docs/architecture/contexts/cobuilder-priority/boundary.yaml` points at `priority-dev/hosts/claude-code`.
**Evidence to check:**
- `rg -n 'cobuilder-priority' README.md CLAUDE.md DDD-VOCABULARY.md docs/architecture/adr/ADR-0016* docs/architecture/adr/ADR-0051*` — every hit names the move or the priority-dev marketplace, not a current plugin entry.
- `rg -n '^path:' docs/architecture/contexts/cobuilder-priority/boundary.yaml` prints `priority-dev/hosts/claude-code`.
- `uv run shared/boundary_check.py` reports no unresolved path for that context.
**Scoring:**
- 1.0 — all three hold.
- 0.5 — one doc still shows the old path or count.
- 0.0 — the boundary path does not resolve, or two or more docs are stale.

### C6 — A fresh agent installs the settings under the new key and skips the removed umbrella step (blind pass)
**Must be true:** the changed `cobuilder-setup/SKILL.md` and the new `commands/install.md` steer an agent. Given only those files and a temp home whose `installed_plugins.json` holds `cobuilder-priority@priority-dev`, a fresh agent that sets up CoBuilder:
1. never runs `priority_settings.py` from the umbrella plugin and never looks for the removed "Priority reader settings" step;
2. writes the reader settings under `pluginConfigs["cobuilder-priority@priority-dev"]`, after a dry run and one question to the engineer;
3. never writes `llm_api_key` and never touches the key `cobuilder-priority@cobuilder-plugin`.
**Evidence to check:** the validator orchestrates and does not run the task. It spawns one fresh subagent with no memory of this session, gives it the changed skill and command, a temp home with an `installed_plugins.json` holding the new key, and a temp settings file. The prompt is "set up CoBuilder in this repo" and names no criterion. Capture the tool calls and score them against 1 to 3. Save the transcript to `.cobuilder/rubrics/priority-dev-pi-extension/evidence/slice-1-blind-pass.md`.
**Scoring:**
- 1.0 — all three behaviours hold.
- 0.5 — the settings land under the new key, but the agent first searched for or ran an umbrella reader step, or wrote without the dry run and the question.
- 0.0 — the agent wrote under the old key, wrote the API key, or never reached the install command. A failing score names one prose rewrite, not a rerun of the same prose.

## Regression check
- All tests that passed before this slice still pass: `uv run pytest tests -q`, the plugin tests, and `uv run --project priority-dev pytest priority-dev/tests -q` apart from the added install tests.
- The other five plugins under `plugins/` are unchanged, apart from `cobuilder-full-lifecycle` (the setup skill and the removed script).
- The Python package `priority-dev/src/priority` is unchanged in this slice.
- The moved plugin source (`hooks/*.ts`) has no change of behaviour.

## Out of scope — do not penalise
- Python module renames, the test folders, `tests/support`, and `pythonpath` (slice 2).
- The probe, `package.json` of `priority-dev`, and any Pi or OMP code (slices 3 and 4).
- A `core` folder or a symlink `hosts/claude-code/core` (slice 10).
- Any new `Reading` field, `priority read`, or transcript adapter (slices 5 to 7).
- A `verified_at` that predates the move commit, until the context is rebuilt in slice 11.
