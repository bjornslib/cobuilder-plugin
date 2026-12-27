---
title: "Bounded Context Canvas — shared"
status: draft
type: architecture
id: BCC-SHARED-001
last_verified: 2026-12-16
owner: bjoerns
related:
  - ../../standard.md
  - "docs/architecture/contexts/shared/boundary.yaml"
---

# Bounded Context Canvas — shared

> Documents `shared/` to the [Architecture Documentation Standard](../../standard.md). Grounded in code as of 2026-12-14 (commit `cf69aed7`). Full treatment. 32 top-level Python files, 40 Python files in `tracker_port/`, 30 Python files in `structure/`, 10 Python files in `review_findings_lib/`, seven reference documents, one JSON message file, and two shared skills. Six symlinks (`plugins/<name>/shared`) point here.

## 1. Name & purpose

**shared** (`shared`). It holds the code that more than one plugin needs: bundle version constants, the record index builder, the index seal, the slice hours reader, the bundle verifier, the migration ladder, the comments ledger, the gate and slice parsers, the boundary check, the prose budget, and the tracker. The tracker is the tracker port, its three adapters (beads, files, fake), the projector, the sync worker, and the `tracker.py` command. Two skills, `mermaid` and `ste-writing`, live here too. The structure signals (`structure_signals.py`, `structure_evidence.py`, and the `structure/` helpers) find the facts that the coach and the architect review mode report. It is the base layer. It does not depend on a plugin.

## 2. Strategic classification

- **Supporting domain.** Plugins meet at the bundle, and this context defines the bundle contract. It also holds the workflow state port (ADR-0040).
- **Model trait:** shared kernel plus tools run by shell. Small modules are imported. Large tools run by `uv run`.

## 3. Ubiquitous language

| Term | Meaning inside this context |
|------|-----------------------------|
| [**Vendoring**](../../../../DDD-VOCABULARY.md#vendoring) | The symlink of `shared/` into each plugin root (ADR-0017). |
| [**Bundle**](../../../../DDD-VOCABULARY.md#bundle) | The directory whose version, layout, and index this context owns. |
| [**Script**](../../../../DDD-VOCABULARY.md#script) | A PEP 723 file. Here it can also be a module that plugins import. |
| [**Plugin**](../../../../DDD-VOCABULARY.md#plugin) | A consumer. Six plugins hold the symlink. Five import or run shared code. `cobuilder-memory` imports none today. |
| [**Prose budget**](../../../../DDD-VOCABULARY.md#prose-budget) | The word caps in `prose_budget.py`. `verify_bundle.py` fails a bundle past twice the cap. |
| [**Stale boundary**](../../../../DDD-VOCABULARY.md#stale-boundary) | A context that `boundary_check.py` lists. |
| [**Tracker port**](../../../../DDD-VOCABULARY.md#tracker-port) | The interface in `tracker_port/port.py`. The glossary assigns it to `cobuilder-packaging`, but the code lives here. |
| [**Tracker adapter**](../../../../DDD-VOCABULARY.md#tracker-adapter) | One implementation of the port: `beads`, `files`, or `fake`. |
| [**Projector**](../../../../DDD-VOCABULARY.md#projector) | `tracker_port/projector.py`. It turns tracker records into the entities of `data/index.json`. |
| [**Tracker CLI**](../../../../DDD-VOCABULARY.md#tracker-cli) | `tracker.py`, the one command for workflow state. |

## 4. Business / capability decisions (what it owns)

- The bundle version constants, the design stages, and the compatibility gate (`_bundle_meta.py`).
- The record index: `build_index.py` is the only writer of `data/adrs.json` and `data/index.json`.
- The index seal (`index_seal.py`): it empties the body of each rubric whose slice is open, so the viewer files hold no blind rubric text. `build_index.py` calls it on every build, and `migrate_bundle.py` calls it on a bundle that an older build wrote.
- The slice hours reader (`slice_hours.py`): it reads the Hours section of each slice report under `docs/plans/<slug>/slice-reports/` into the `slice_hours` kind of the index.
- The two-ladder migration: layout (`bundle_format`), then data (`schema_version`). Also `strip_goal_stage.py`, which removes a stage that the tracker already holds.
- The bundle verifier and the decision-state validator.
- The comments ledger, the gate-block parser, and the slice-table parser.
- The boundary check, the prose budget, and the habit-smells scan (`habit_smells.py`).
- The tracker port, its adapters, the projector, the sync state and worker, and the `tracker.py` operations. The `bd` command runs only in `bd_runner.py`.
- The structure signals: `structure_signals.py`, `structure_evidence.py`, and the `structure/` helpers. They report facts, never a verdict.
- It does **not** own: any narrative, ADR text, or viewer code. It does not author content.

## 5. Inbound communication (consumers)

| Consumer | Via |
|----------|-----|
| pr | Import `_bundle_meta` and `_manifest`. Shell: `migrate_bundle`, `build_index`, `verify_bundle`, `prose_budget`, `boundary_check`, `tracker`. Skill call with the shared path as the fallback: `mermaid` and `ste-writing` |
| artifact | Import `_bundle_meta`, `ledger`, `gate_status`, `slice_table`, and `tracker_port.reader`. Shell: `build_index`, `migrate_bundle`, `tracker`. Path: `ste-lint.py` in a canvas reference |
| implement | Import `slice_table`, `gate_status`, and `tracker_port.reader` in `verify_gate.py`. Import `structure_signals` and `structure.keys` in `structure_runner.py`. Shell: `build_index`, `tracker`, and `structure_evidence` in VALIDATE. The tracker hook scripts run `tracker.py` by subprocess. `structure_runner.py` reads `structure-messages.json` by path, and the build skill links `pull-request-refresh.md` |
| architect | Shell only: `build_index`, `migrate_bundle`, `verify_bundle`, `prose_budget`, `boundary_check`, `validate_decision_state`, `habit_smells`, `tracker`, and `structure_evidence` in architect review mode. The design-mode reference links `pull-request-refresh.md`. The skill calls `ste-writing`, with the shared path as the fallback |
| cobuilder-packaging | `watch_feedback.py` imports `ledger`. The install command and setup skill run `tracker.py`, `build_index`, `strip_goal_stage`, and `structure_signals` |
| cobuilder-memory | Holds the symlink. It imports and runs nothing from `shared/`. |
| priority-dev | No symlink and no import. Two of its tests run `boundary_check.py --paths` |

## 6. Outbound communication (dependencies + integration pattern)

| Depends on | Integration pattern |
|------------|--------------------|
| Standard library, PyYAML, optional `ulid`, lazy `PIL` | External packages, resolved by `uv` |
| The artifact viewer file | **SMELL.** `migrate_bundle.py` finds and copies `plugins/artifact/viewer/index.html`. See Recorded smells. |
| git | `build_index.py`, `boundary_check.py`, `validate_decision_state.py`, `habit_smells.py`, and `structure/git.py` run `git` through `subprocess` |
| The `pr` commands | `migrate_bundle.py` names `/pr:baseline` and `/pr:generate` in its error text. It names them as text only, and it runs nothing. |
| The `docs/architecture/contexts/*/boundary.yaml` files | `structure/boundary.py` and `structure/slice_edges.py` read them by glob |
| The `bd` binary | Only `bd_runner.py` runs it. `beads*.py` build the arguments. |
| The `habit-sensors` tool | `habit_smells.py` runs it by subprocess when it is on the PATH. |
| `uv` | `sync_state.spawn_worker` starts `uv run tracker.py sync-worker` detached. |

## 7. Public interface (what it publishes)

The symbols in `boundary.yaml` `public_interface`: the `_bundle_meta` constants and functions, `_manifest.rewrite_manifest`, the `ledger` API, `gate_status`, `slice_table`, `tracker_port.reader`, the shell tools, the two shared skills, and the structure entry points `structure_signals.py`, `structure_evidence.py`, and `structure.keys.finding_key`. The reference documents `tracker-usage.md`, `tracker-backfill.md`, `tracker-adapter-beads.md`, and `prose-budget.md` describe the tracker and the prose caps. `naming-rules.md` holds the naming rules that architect design mode and implement build read. `structure-messages.json` holds the coach text that `structure_runner.py` reads by path. `pull-request-refresh.md` holds the steps that record merged pull requests at the start of a session.

## 8. Owned data / state

- The code, the reference documents, `structure-messages.json`, the formula `tracker_port/formulas/slice-loop.toml`, and the two shared skills.
- The derived files it writes into a bundle: `data/index.json`, `data/adrs.json`, the matching `.js` copies and `designs.js`, `bundle.json` updates, and the refreshed `viewer/index.html` copy.
- The sync files in `.cobuilder/` of the host repo: `sync-dirty`, `sync-lock`, `sync-status.json`, and `sync-worker.log`.
- It owns no authored source. It reads `docs/`. It writes derived records into `docs/` only: `habit-smells.json` from `habit_smells.py`, and `structure-findings.json` from `structure_evidence.py --out`, which architect review mode points at `docs/architecture/review/`.

---

## C2 — Container diagram

```mermaid
flowchart TB
    subgraph sh["shared/"]
        meta["_bundle_meta, _manifest<br/>leaf modules"]
        idx["build_index, verify_bundle,<br/>validate_decision_state"]
        mig["migrate_bundle,<br/>strip_goal_stage"]
        led["ledger, gate_status,<br/>slice_table"]
        seal["index_seal, slice_hours"]
        chk["boundary_check,<br/>prose_budget, habit_smells"]
        trk["tracker.py"]
        tp["tracker_port/<br/>port, adapters, projector,<br/>sync worker"]
        skl["skills: mermaid, ste-writing"]
        sx["structure signals:<br/>structure_signals, structure_evidence,<br/>structure/ helpers"]
    end
    plugins["plugins via symlink"]
    bundle[("bundle directory")]
    docs[("docs/ authored")]
    bd[("bd tracker")]
    viewer["artifact viewer file"]

    plugins -->|import| meta
    plugins -->|import| led
    plugins -->|import reader| tp
    plugins -->|uv run| idx
    plugins -->|uv run| mig
    plugins -->|uv run| chk
    plugins -->|uv run| trk
    plugins -->|Skill call| skl
    plugins -->|import or uv run| sx
    trk --> tp
    idx --> tp
    idx --> seal
    mig --> tp
    mig --> seal
    tp -->|bd_runner only| bd
    idx -->|reads| docs
    idx -->|writes index| bundle
    mig -->|writes| bundle
    mig -.->|SMELL: probes path| viewer
```

## C3 — Component diagram

```mermaid
flowchart LR
    bm["_bundle_meta.py<br/>stdlib only"]
    mf["_manifest.py"]
    bi["build_index.py"]
    vb["verify_bundle.py"]
    mg["migrate_bundle.py"]
    gs["gate_status.py"]
    iseal["index_seal.py"]
    hrs["slice_hours.py"]
    st["slice_table.py"]
    pb["prose_budget.py"]
    bc["boundary_check.py"]
    tc["tracker.py"]
    subgraph tp["tracker_port/"]
        co["cli_operations, config"]
        rd["reader, projector"]
        pr["plan_*, regenerate,<br/>repair_*"]
        bd["beads*, bd_runner"]
        sy["sync_state, sync_worker"]
    end

    subgraph sx["structure/"]
        ss["structure_signals.py,<br/>structure_evidence.py"]
        sh["30 helpers: boundary, duplicates,<br/>folders, git, keys, locality, names,<br/>packet, rename_drift, repo_*, slice_*,<br/>source_roots, vocabulary"]
    end

    ss --> sh
    mf --> bm
    mg --> bm
    bi --> bm
    bi --> gs
    bi --> st
    bi --> pb
    bi --> iseal
    bi --> hrs
    mg --> iseal
    bi --> rd
    vb --> bm
    vb --> pb
    vb --> bc
    tc --> co
    co --> bm
    co --> sy
    rd --> co
    pr --> gs
    pr --> st
    pr --> bm
    co -.-> bd
    bd --> sy
```

**Key invariant(s) (encoded in `boundary.yaml`):** `_bundle_meta.py` imports only the standard library. `ledger.py`, `gate_status.py`, `slice_table.py`, `index_seal.py`, and `slice_hours.py` are leaves. No file in `shared/` imports a plugin as Python. Only `bd_runner.py` runs the `bd` command. Only `BeadsAdapter.sync` runs `bd sync`. The `structure/` package imports only the standard library and its own modules. `structure_evidence.py` also imports PyYAML when it loads.

## Recorded smells (→ ADR candidates)

1. **Shared reaches into the artifact plugin.** `migrate_bundle.py` `find_viewer_source` (lines 347-380) probes `plugins/artifact/viewer/index.html` and the sibling `artifact/<version>/viewer/index.html` cache. A warning at line 587 names `plugins/artifact/`. A base layer should not know a plugin path. ADR candidate: pass the viewer path as an argument.
2. **Comments name plugin paths.** `_bundle_meta.py` line 32 names `plugins/artifact/viewer/src/shell/workDeck.ts`. `slice_table.py` lines 23-24 name two plugin scripts. They are comments, so nothing breaks. Replace them with plugin names.
3. **Run-from-cache hazard.** CLAUDE.md warns that the installed cache copy refreshes the viewer with an older build. It is the same coupling as smell 1.
4. **The `bd` rule is wider than the code.** CLAUDE.md says only `beads*.py` and `bd_runner.py` name `bd`. In code, `config.py` reads the `bd` key of `tracker.yaml` and builds `BdRunner` and `BeadsAdapter`. Two comments in `fake_support.py` and `record.py` also say `bd`. No command runs there. `tests/test_tracker_docs.py` skips `shared/tracker_port/`, so no test holds the narrow rule. ADR candidate: name `config.py` in the rule, or move the beads branch into a beads module.
5. **The sync rule is wider than the code.** CLAUDE.md says only the beads adapter and `sync_worker.py` run a sync. In code, `sync_once` in `sync_state.py` calls `adapter.sync()`, and `cli_operations.py` calls `sync_once` for the `sync` operation. The spawner also sits in `sync_state.py`. The `bd sync` command itself runs only in `BeadsAdapter.sync`, and the hook scripts never call `bd`. ADR candidate: widen the rule to name `sync_state.py` and the CLI `sync` operation.
6. **The glossary puts the tracker terms in the wrong context.** `DDD-VOCABULARY.md` assigns Tracker port, Tracker adapter, Projector, and Tracker CLI to `cobuilder-packaging`. The code is in `shared/`. Move the terms or document the split.
7. **A plugin path names the cache in code.** `shared/structure/boundary.py` line 23 sets `CACHE_PREFIX = "plugins/cache/"`, and line 145 skips any reference that starts with it. This is code, not a comment, and it is the same coupling as smell 1. ADR candidate: pass the prefix in from the caller.

## Open items

- **The priority reader left `shared/`.** The priority core is at `priority-dev/core/`, with a committed copy in each host under `priority-dev/hosts/`. No TypeScript file exists under `shared/`, and the priority reader imports no shared code.
- **ADR candidates from this run:** smells 1 and 2 above, still open. Smell 3 follows smell 1. No new violation: `tracker_port/`, `habit_smells.py`, and the other files added since 2026-10-08 import only the standard library, PyYAML, and sibling shared modules.
- `governed_by` lists ADR-0040, ADR-0048, and ADR-0055, which map to `shared`. ADR-0017 anchors to `cobuilder-packaging`. No `linear` adapter of ADR-0048 is in code.

## Governing decisions

ADR-0017 (vendored shared code and bundle compatibility), ADR-0006 (three-phase bundle self-migration), and ADR-0022 (gate doc projection into the index). The tracker code follows ADR-0040 (tracker port), ADR-0031 (beads storage), ADR-0041 (tracker reminder hook), and ADR-0042 (sync). ADR-0047 covers the program stage from the tracker. ADR-0049 covers the structure signals that the coach and VALIDATE report. These ADRs anchor to `cobuilder-packaging`, so they are not in `governed_by`. Two decided ADRs anchor here. ADR-0048 adds a Linear adapter to `tracker_port/`. It is not built, and the code has no Linear adapter yet. ADR-0055 adds a portfolio file and a portfolio report to `shared/`. It is built, in `portfolio*.py` and the rule modules.
