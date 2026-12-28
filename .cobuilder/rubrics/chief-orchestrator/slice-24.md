# Rubric: Slice 24 — The build writes a kit with no Claude Code construct

Feature: chief-orchestrator
Epic: chief-orchestrator/C7
Slice goal: One command writes the CoBuilder kit and its manifest. A skill with a known construct fails the build by name.
Test command: `cd priority-dev && npx vitest run cobuilder_kit && npm test`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A known Claude Code construct fails the build [CRITICAL]
**Must be true:** The build exits with an error that names the skill and the construct, and the written kit holds none.
**Evidence to check:**
- Run `cd priority-dev && npx vitest run cobuilder_kit`.
- Copy the plugin folders, add each entry of `refused_constructs.json` to one skill, and run `build_kit.mjs` on the copy.
- Search the real kit for `CLAUDE_PLUGIN_ROOT`, `AskUserQuestion`, and agent names with a colon.
**Scoring:**
- 1.0 — each entry fails by name with a non-zero exit, and the search finds nothing
- 0.5 — some entries fail, or the error gives no skill name
- 0.0 — the build succeeds with a refused construct

### C2 — A gate or a question asks you [CRITICAL]
**Must be true:** Each gate or question of a skill becomes `raise_blocker` with `to: engineer`.
**Evidence to check:**
- Build a fixture skill with a question, and read its output file.
- List each gate of the `implement` build skill, and search the kit copy for `raise_blocker` at each one.
**Scoring:**
- 1.0 — the fixture and each listed gate name `raise_blocker` with `to: engineer`
- 0.5 — tool questions are mapped, but one prose gate still waits for a chat answer
- 0.0 — a gate can pass with a model answer

### C3 — One command writes a kit that stands alone
**Must be true:** `package.json` has a `pi` key, with `skills/`, `agents/`, `extensions/`, `scripts/`, and `shared/` of `architect`, `pr`, `artifact`, and `implement`.
**Evidence to check:**
- Run `node priority-dev/cobuilder_kit/build_kit.mjs`, then copy the kit to an empty folder.
- Resolve each path that a skill or script names from the copy.
**Scoring:**
- 1.0 — all four plugins are there, no `cobuilder-memory` file is there, and each path resolves
- 0.5 — one path or script folder is missing
- 0.0 — there is no kit, or paths point at the repo

### C4 — Agents, tools, and models are renamed everywhere
**Must be true:** Each agent is `plugin-name`, each spawn names it, and each tool and model name is mapped.
**Evidence to check:**
- Compare the agent names of the kit with each spawn line in the skills.
- Read the agent frontmatter against `mappings.json`.
**Scoring:**
- 1.0 — each spawn matches an agent file, and no source name is left
- 0.5 — one or two names are wrong
- 0.0 — spawns name agents that do not exist

### C5 — The manifest names each file, and the sources stay
**Must be true:** The manifest gives plugin, version, and commit for each file. Git ignores the kit, and no plugin file changes.
**Evidence to check:**
- Compare the manifest with the file list, `plugin.json`, and `git log`. Run `git status --short` after a build.
- Read `docs/architecture/contexts/priority-dev/boundary.yaml`: only the kit build may read plugin folders.
**Scoring:**
- 1.0 — each file is listed, the tree is clean, and the boundary record states the exception
- 0.5 — the manifest misses a field or the boundary record is unchanged
- 0.0 — there is no manifest, or plugin sources changed

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `priority-dev/cobuilder_kit/`, `docs/architecture/contexts/priority-dev/boundary.yaml`, `.gitignore`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The install in the agent template and the live run (slice 26)
- The `engineer` target of `raise_blocker` in the host (slice 25)
- The coach extension (slice 27)
