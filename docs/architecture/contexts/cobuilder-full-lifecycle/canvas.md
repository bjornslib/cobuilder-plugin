---
title: "Bounded Context Canvas — cobuilder-full-lifecycle"
status: draft
type: architecture
id: BCC-COBUILDER-FULL-LIFECYCLE-001
last_verified: 2026-11-29
owner: bjornslib
related:
  - ../standard.md
  - "docs/architecture/contexts/cobuilder-full-lifecycle/boundary.yaml"
---

# Bounded Context Canvas — cobuilder-full-lifecycle

> Documents `plugins/cobuilder-full-lifecycle` to the [Architecture Documentation Standard](../standard.md). Grounded in code as of 2026-11-29 (commit `c4071c1`). Light treatment: one command, two skills, one script, and a manifest.

## 1. Name & purpose

**cobuilder-full-lifecycle** (`cobuilder-full-lifecycle`). The umbrella plugin. It depends on the four sibling plugins and holds the one install command, `/cobuilder-full-lifecycle:install`. It does not build, review, or narrate anything itself.

## 2. Strategic classification

- **supporting domain**: it sets up and routes, and the sibling plugins do the work.
- **Model trait:** a procedure in a skill, with each install step behind an engineer confirmation.

## 3. Ubiquitous language

| Term | Meaning inside this context |
|------|-----------------------------|
| [**Plugin**](../../../../DDD-VOCABULARY.md#plugin) | The umbrella is one of the six plugins, and its manifest lists four of the others as dependencies |
| [**Structure config**](../../../../DDD-VOCABULARY.md#structure-config) | The install writes it after the engineer approves it |
| [**Coach**](../../../../DDD-VOCABULARY.md#coach) | The install proves the coach through the coach check of implement |

## 4. Business / capability decisions (what it owns)

- The install: habit-hooks and its detectors, the structure config, the glossary check, the Hindsight allow rules, and the tracker backfill.
- The router skill that names the command of each plugin.
- `watch_feedback.py`, by the known gap in CLAUDE.md.
- It does **not** own: the coach, the tracker, or any agent or hook.

## 5. Inbound communication (consumers)

| Consumer | Via |
|----------|-----|
| The engineer | `/cobuilder-full-lifecycle:install` |
| implement | `/implement:install` calls `Skill("cobuilder-setup")` |

## 6. Outbound communication (dependencies + integration pattern)

| Depends on | Integration pattern |
|------------|--------------------|
| shared | Shared Kernel: `ledger` import, and scripts run by shell |
| implement | OHS: `Skill("build", args="coach-check")` |
| architect, pr, artifact | Conformist: manifest dependencies, named by mode only |

## 7. Public interface (what it publishes)

`/cobuilder-full-lifecycle:install`, `Skill("cobuilder-setup")`, `Skill("cobuilder-full")`, and `scripts/watch_feedback.py`.

## 8. Owned data / state

None of its own. The install writes `.habit-hooks/config.toml`, `.cobuilder/structure-signals.json`, `.cobuilder/tracker.yaml`, and the allow rules in the target repo, each after confirmation.

---

## C2 — Container diagram

```mermaid
flowchart TB
    eng[Engineer] --> cmd[install command]
    cmd --> setup[cobuilder-setup skill]
    setup -->|uv run| shared[shared scripts]
    setup -->|Skill build coach-check| impl[implement plugin]
    setup -->|subprocess, after OK| tools[habit-hooks, npm, uv]
    watch[watch_feedback.py] -->|import ledger| shared
```

## C3 — Component diagram

```mermaid
flowchart LR
    commands --> skillSetup[skill-setup]
    skillSetup --> sharedScripts[shared symlink]
    scripts --> sharedScripts
    skillRouter[skill-router]
```

**Key invariant(s) (encoded in `boundary.yaml`):** the umbrella names no other plugin's path, ships no agent or hook, and runs no `bd` command.

## Governing decisions

- [ADR-0025](../../adr/ADR-0025-implement-ships-slice-agents-and-a-coaching-hook.md), ADR-0039, and [ADR-0051](../../adr/ADR-0051-confirmed-structure-findings-become-tidy-slices-or-backlog-items.md).
