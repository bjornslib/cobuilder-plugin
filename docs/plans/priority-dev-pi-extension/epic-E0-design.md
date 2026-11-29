# Epic E0: Layout

Feature: priority-dev-pi-extension
Epic ID: E0

Follows `02-architecture.md` (layout and Fit table) and `03-program-design.md`
(E0 file map). If the two differ, `02-architecture.md` wins.

## Scope and Intent

**Outcome:** the whole priority reader lives under `priority-dev/`. The Claude
Code plugin installs from the priority-dev marketplace. Each Python file sits
at a path that names its result. No behaviour changes.

In scope:

- Move `plugins/cobuilder-priority/` to `priority-dev/hosts/claude-code/`.
- Add the priority-dev marketplace. Install key: `cobuilder-priority@priority-dev`.
- Drop the plugin from the cobuilder-plugin marketplace and from the umbrella install.
- Move `priority_settings.py` into the plugin as `/cobuilder-priority:install`.
- Rename and regroup the Python modules and the tests as `03-program-design.md` lists.

Out of scope: any change of code behaviour, the `transcripts/` folder (E2),
`reading/read_session.py` (E3), the TypeScript core (E5), and any move of
`brief/transcript.py` (E2 moves it).

**Constraints:**

- The Python project stays at the root of `priority-dev/`. `uv run priority`
  and `priority_dev_dir` do not change (ADR-0045).
- Nothing outside `priority-dev/` may name the plugin, except the records that
  say where it moved (README, CLAUDE.md, ADR-0016, ADR-0051, boundary records).
- The plugin keeps its name `cobuilder-priority`. Only its marketplace and its
  install key change. A user who installed the old key must install again. The
  README of the plugin says so.
- Habit-smell limits: no new file over about 200 lines.

## Files Touched

Slice 1, plugin and repo:

| Path | Action |
|---|---|
| `plugins/cobuilder-priority/**` → `priority-dev/hosts/claude-code/**` | Move the whole folder with `git mv`. Delete the unused `shared` symlink |
| `priority-dev/.claude-plugin/marketplace.json` | New. One entry, `cobuilder-priority`, `source: "./hosts/claude-code"`, same version as `plugin.json` |
| `.claude-plugin/marketplace.json` | Drop the `cobuilder-priority` entry |
| `plugins/cobuilder-full-lifecycle/scripts/priority_settings.py` → `priority-dev/hosts/claude-code/scripts/priority_settings.py` | Move. `KEY` becomes `cobuilder-priority@priority-dev` |
| `priority-dev/hosts/claude-code/commands/install.md` | New. `/cobuilder-priority:install` |
| `plugins/cobuilder-full-lifecycle/skills/cobuilder-setup/SKILL.md` | Remove the "Priority reader settings" part, and its name in the intro list. Add one line that names `/cobuilder-priority:install` |
| `tests/test_plugin_manifests.py` | Drop `cobuilder-priority` from `PLUGINS_ALLOWED_HOOKS`, from the marketplace name set, and drop `test_cobuilder_priority_with_hooks_passes_install_surface` |
| `tests/test_install_priority_settings.py` → `priority-dev/tests/install/test_install_priority_settings.py` | Move. `SCRIPT`, `KEY` change. `test_setup_skill_names_the_script` becomes a check that the install command names the script |
| `README.md`, `CLAUDE.md`, `DDD-VOCABULARY.md`, ADR-0016, ADR-0051 | Plugin count and lists: drop the plugin, name the priority-dev marketplace, and fix the test command `claude plugin test priority-dev/hosts/claude-code` |
| `docs/architecture/contexts/cobuilder-priority/{boundary.yaml,canvas.md}` | `path` and every module path move. `verified_at` follows the move commit |
| `docs/architecture/contexts/{priority-dev,shared}/boundary.yaml` | Fix paths that name the old plugin folder |

Slice 2, Python:

| Path | Action |
|---|---|
| `priority-dev/src/priority/**` | The rename map of `03-program-design.md` ("Python source map"). New `__init__.py` in `optimiser/`, `reading/`, `evaluation/judge/` |
| `priority-dev/pyproject.toml` | `pythonpath = ["src", "tests/support"]` |
| `priority-dev/tests/**` | The 63 `test_*.py` files into one folder per source folder. The 12 `*_support.py` files go to `tests/support/`. `snapshots/` goes to `tests/brief/snapshots/`. `conftest.py` stays |
| `priority-dev/probes/**`, `priority-dev/tools/**`, docs | Fix any `priority.<old>` import or path string. Grep finds them |

## Types & Signatures

No new type. Two contracts change.

```python
# slice 1: unchanged CLI of the moved script, new key
KEY = "cobuilder-priority@priority-dev"   # installed_plugins.json key and pluginConfigs key
# uv run priority_settings.py --settings S --installed-plugins I [--priority-dev-dir D] [--write]
# stdout JSON: {"status": "absent"|"planned"|"unchanged"|"written", "key": KEY, "options"?: {...}}
# exit 0 for every status; 1 settings not a JSON object; 2 installed but no usable priority-dev dir
```

```jsonc
// priority-dev/.claude-plugin/marketplace.json
{ "name": "priority-dev",
  "owner": { "name": "Bjorn Schliebitz" },
  "plugins": [ { "name": "cobuilder-priority", "source": "./hosts/claude-code",
                 "description": "...", "version": "<plugin.json version>" } ] }
```

`/cobuilder-priority:install` is a command file. The plugin has no `skills/`
folder, so the command holds the steps itself (this differs from the thin-command
rule of CLAUDE.md, because the plugin ships no skill; see Risks). The steps are
the ones that the umbrella skill held: check the plugin is installed, find the
priority-dev folder (the repo's `priority-dev/` or ask), dry run, ask once, run
with `--write`, never write the API key.

Module moves: each `from priority.<old> import` line becomes the new module
path. `priority.config` becomes `priority.model_settings` in every import,
including `tests/conftest.py`.

## Slice Decomposition

| # | Slice | Ends with |
|---|---|---|
| 1 | Plugin from the priority-dev marketplace | `04-slices.md`, slice 1 |
| 2 | Python files named by their result | `04-slices.md`, slice 2 |

Order: slice 1 first. It moves the install test into `priority-dev/tests/install/`,
and slice 2 then sees that folder when it adds `tests/support` to `pythonpath`.
Slice 2 takes its "before" test count after slice 1.

## Test Plan

Slice 1:

- `claude plugin test priority-dev/hosts/claude-code` passes, with the same
  test files as before (25 files).
- `uv run pytest tests -q` passes. `tests/test_plugin_manifests.py` no longer
  names the plugin.
- `uv run --project priority-dev pytest priority-dev/tests/install -q` passes the moved settings tests under the new key.
- `claude plugin validate priority-dev` passes (marketplace and plugin).
- A blind pass on the changed setup skill and the new install command, per
  `SKILL.md` Gate 4c special case. The transcript goes to the slice evidence.

Slice 2:

- Test count before and after is equal. Count with `uv run --project priority-dev pytest priority-dev/tests -q --co -q`, then add up the per-file counts: the last line is one file's count, not the total.
- `uv run --project priority-dev pytest priority-dev/tests -q` passes.
- The saved D1 program (`probes/programs/gepa-armC3s-seeded-budget5-seed7.json`)
  loads into `Interpreter`.
- `priority interpret` on a stored fixture with a fixed stub model prints the same JSON before and after.
- `uv run shared/structure_evidence.py --repo --out /tmp/x.json` shows no
  `twin-name` finding under `priority-dev/src`.
- `grep -rn` finds no old module path (`priority.config`, `priority.run_folder`,
  `priority.optimise`, `priority.trainset`, `priority.valset`, `priority.gepa_log`,
  `priority.structure_diff`, `priority.digest_store`, `interpreter.signatures`,
  `interpreter.module`, `interpreter.calls`, `evaluation.runner`, `evaluation.judge_check`, `replay.runner`, …).

## Risks & Open Questions

- **The old install key.** An engineer with `cobuilder-priority@cobuilder-plugin`
  installed must reinstall. The plugin README says so. The script writes only the new key and
  never reads the old one. Not handled in code: one user, one machine.
- **Command or skill.** CLAUDE.md says commands are thin and skills hold the
  procedure. The plugin ships no skill, and adding a `skills/` folder is more
  surface for one install step. This design keeps the steps in the command file. Gate 4a
  can overrule it. If it does, the rubric C6 reads the skill instead.
- **`03-program-design.md` conflict.** None found. Its test map lists 63 test files and 12 support files. The count of
  collected tests, not of files, is the check.
- **`pythonpath` for support files.** A wrong `pythonpath` shows as an import error at collection, so the test
  count falls. The count check catches it.
- **Docs that name old paths.** `docs/architecture/**` records outside the
  four named may name `plugins/cobuilder-priority`. Slice 1 greps and fixes the live
  records. Superseded designs and ADR bodies keep old paths as history; only the
  front matter and a pointer change.
- **Boundary record.** `shared/boundary_check.py` lists a context as stale when its path has a later commit
  than `verified_at`. Set `verified_at` after the move commit lands, or accept the notice until E5.
