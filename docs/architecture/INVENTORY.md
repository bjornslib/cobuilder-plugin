# Architecture documentation inventory

Tracks the documentation status of each bounded context under
`docs/architecture/contexts/`, per `skills/architecture/references/standard.md` §8.

## Contexts

| Context | Status | canvas.md | boundary.yaml | Governing ADRs | Last verified |
|---|---|---|---|---|---|
| `cobuilder-packaging` | documented | yes | yes | ADR-0016 (approved), ADR-0017 (approved), ADR-0024 (approved) | 2026-10-08 |
| `architect` | documented | yes | yes | none anchored (see findings) | 2026-12-20 |
| `pr` | documented | yes | yes | none anchored (see findings) | 2026-10-08 |
| `artifact` | documented | yes | yes | ADR-0050 (decided) | 2026-12-14 |
| `implement` | documented | yes | yes | ADR-0049 (decided). ADR-0025, ADR-0041, ADR-0042 anchor to cobuilder-packaging | 2026-12-14 |
| `shared` | documented | yes | yes | ADR-0048 (decided), ADR-0055 (decided) | 2026-12-14 |
| `priority-dev` | documented | yes | yes | none anchored | 2026-11-10 |

The `shared`, `artifact`, and `implement` records carry `verified_at: cf69aed75ec2109f2c8887e4bafd7ba71f297fa7` (2026-12-14). The `architect`, `pr`, and `cobuilder-packaging` records keep older commits, and `boundary_check.py` lists them as stale. A check on 2026-12-20, on the review-findings branch, re-checked `shared` and `architect` at `30e1d08297166e4a2d677526956d1c364f09dbbd`. The merge of 2026-12-23 combined both sets of records by hand, and no describe run has checked the merged tree. The `priority-dev` record carries `verified_at: 4cf849b`.

## Findings of 2026-12-14

Describe mode ran over `shared`, `artifact`, and `implement` on branch `design/portfolio-status`, at commit `cf69aed7`. The portfolio-status design asked for it, because the boundary check named the three contexts as stale. The pass checked each rule below against the imports and the path strings in code. It fixed no code.

**Rules that hold (verified):**

- No file in `shared/` imports a plugin as Python.
- The two new leaf modules, `index_seal.py` and `slice_hours.py`, import only the standard library.
- The `bd` command still runs only in `bd_runner.py`, and `tracker_port/` has no change since the last check.
- `plugins/artifact` imports only shared modules and calls only its own skill.
- `plugins/implement` names no path of another plugin in code. One comment in `verify_gate.py` still does.

**Records with a wrong claim:**

- The `implement` canvas said that `shared/structure_signals.py` does not exist. It exists, and `structure_runner.py` imports it.
- The `implement` records called `habit_coach.py` stdlib only. It now imports `structure_runner.py`, which imports the shared structure signals.
- The line numbers of three smells moved, and the record now names the new lines.

**Open items:**

- ADR-0048 (Linear adapter) and ADR-0055 (portfolio) anchor to `shared`. The team decided both and has not built them. The code has no Linear adapter, `portfolio.py`, or `portfolio_report.py`.
- The seven smells of `shared` and the three smells of `implement` stay open. The pass found no new smell.

## Findings of 2026-11-10

Describe mode ran over `priority-dev/` (branch `design/priority-dev-cc-plugin`, commit `4cf849b`). It documented one new context. Each rule below was checked against the AST import graph and grep of path strings. Nothing was fixed.

**Rules that hold (verified):**

- No `.py` file in `priority-dev/src`, `tools`, or `tests` names a `plugins/` or `shared/` path.
- No module outside `priority-dev/` imports `priority.*`. The context has no inbound edge.
- `boundary_check.py --paths priority-dev/ --require` returns `priority-dev: ok`.

**Open items (not verified):**

- `replay/drills.py` imports `litellm`. Its importers are not traced.
- `litellm` and `pydantic` are imported but not declared in `pyproject.toml`.

## Findings of 2026-10-08

Describe mode ran over the whole repo. It documented five new contexts and re-verified
`cobuilder-packaging`. Every rule below was checked with grep against Python imports,
`Skill(...)` calls, path strings, and symlinks. Nothing was fixed. Each smell is an ADR
candidate.

**Rules that hold (verified):**

- No Python import crosses a plugin boundary. Plugins import only `shared/` modules,
  through the symlink `plugins/<name>/shared`.
- Only `plugins/implement` has `agents/` and `hooks/`. No plugin ships an MCP server.
- The viewer source has no live reference to a script or a plugin path.
- Each command makes its `Skill(...)` calls into its own plugin. The one exception is
  `implement` `debug` (smell 6).
- `ADR-0017`'s `require_compatible` gate exists at `shared/_bundle_meta.py` line 84. The
  2026-08-21 finding that it was absent is out of date.

**Smells found (ADR candidates):**

1. `architect` reads the `pr` odyssey skill's `SKILL.md` and reference files by name:
   10 mentions in `design-mode.md`, 8 in `SKILL.md`, 1 in `decision-records.md`. The `pr`
   plugin is not in the `architect` manifest.
2. `pr` cites the `architect` architecture skill's `references/decision-records.md` and
   templates in `decision-records-lite.md`, `adr-template.md`, and `SKILL.md`.
3. `pr` calls `Skill("architect:architecture")` but its `plugin.json` lists only
   `artifact` as a dependency.
4. `shared/migrate_bundle.py` probes `plugins/artifact/viewer/index.html` and the sibling
   artifact install cache. A base layer names a plugin path.
5. Comments name plugin paths: `shared/_bundle_meta.py:32`, `shared/slice_table.py:23-24`,
   and `plugins/implement/scripts/verify_gate.py:98-100`.
6. Cross-plugin `Skill(...)` names carry no plugin prefix: `implement` `commands/debug.md`
   line 26 (`architecture`), and the `cobuilder-artifacts` calls in `architect` and
   `implement`.
7. `.claude-plugin/marketplace.json` lists `artifact` twice.
8. All ADRs that carry a `maps_to.context` name `cobuilder-packaging`, and ADR-0016 lists
   root paths that no longer exist. No ADR anchors to the five new contexts, so their
   `governed_by` lists are empty.

**Resolved since 2026-08-21:** the four smells about `skills/odyssey` and
`skills/architecture` paths in script error text no longer match any file.

## Earlier findings for `cobuilder-packaging` (2026-08-21, kept as history)

Documented by Describe mode on 2026-08-21. Module list: `.claude-plugin/`, `commands/`,
five skill directories (`architecture`, `odyssey`, `mermaid`, `ste-writing`,
`collaborate-with-user`), `scripts/` (18 PEP-723 files), and `viewer/index.html`. This is
the current single-plugin shape (`cobuilder-architect` v0.4.0), not the five-plugin shape
ADR-0016 proposes -- that split has not happened yet.

**ADR unblock.** ADR-0016 and ADR-0017 were both stuck at `state: tentative` because no
`boundary.yaml` existed for `cobuilder-packaging`. This context bundle exists now, so both
ADRs can move toward `approved` as a separate, human decision. Neither ADR was edited by
this pass.

**Update on 2026-09-14, which was not a re-verification.** Two things changed since the
pass above. First, ADR-0016 and ADR-0017 both reached `state: approved`, and ADR-0024
reached `state: approved` and added itself to `boundary.yaml`'s `governed_by` list. The
table above now names all three. Second, the plugin split happened. The findings below
describe `cobuilder-architect` v0.4.0 as one plugin, and the repo now holds five:
`architect`, `implement`, `pr`, `artifact`, and `cobuilder-full-lifecycle`. Describe mode
did not run on 2026-09-14, so every finding below stays unchecked against the new shape.
Treat the four smells as leads, not as current facts.

**Smells found (ADR candidates), all verified by grep, none fixed here:**

1. `skills/architecture/SKILL.md:83-84` hardcodes the path `skills/odyssey/SKILL.md`
   inside Design mode's Hub-resolution step.
2. `skills/odyssey/SKILL.md:32-33` hardcodes the path `skills/architecture/SKILL.md` when
   pointing at Design mode. The coupling in (1) and (2) runs both directions.
3. `scripts/build_designs.py:299`, `scripts/build_adrs.py:217`, and
   `scripts/validate_decision_state.py:433` embed the literal path
   `skills/architecture/references/...` inside a validation-failure error message.
4. `scripts/build_diagrams.py:9,273`, `scripts/render_review.py:9`, and
   `scripts/verify_bundle.py:86` embed the literal path `skills/odyssey/references/...`
   in comments or error text.

None of the four break anything today -- all five skills and all 18 scripts still ship
inside one plugin (`cobuilder-architect`). All four become real violations of ADR-0016's
invariant ("no plugin reads or imports another plugin's files") the day
`architecture` and `odyssey` ship as separate plugins, because a path reference into a
sibling plugin's cache does not resolve. Recorded in `boundary.yaml`'s
`forbidden_dependencies`, each marked `SMELL`, with a `why`.

**Verified absence (not a smell -- confirms a rule holding):** `viewer/index.html` never
imports or executes anything under `scripts/`. Its one mention of `scripts/` (line 854) is
a code comment, not a live reference the browser resolves.

**Confirmed not yet implemented:** ADR-0017's `require_compatible()` gate function does
not exist in `scripts/_bundle_meta.py`. The file holds only the three version constants
described in ADR-0017's own Context section. This is a design that has not been built, not
a drift finding.

**Left unverified, and left out of the boundary record:**

- Whether the symlink-dereference mechanism ADR-0017 proposes for a marketplace-root
  `shared/` directory actually works for a directory of Python files, as opposed to a
  skill's `references/` directory (the only case Claude Code's own docs confirm). ADR-0017
  itself already flags this as unverified before implementation. This canvas does not
  re-verify it, because `shared/` does not exist yet -- there is no code to check.
- Any cross-plugin edge, because only one plugin exists in this repository today. The
  `forbidden_dependencies` entry for "another plugin's files" is recorded pre-emptively
  from the ADR-0016 invariant, not from an observed violation.
