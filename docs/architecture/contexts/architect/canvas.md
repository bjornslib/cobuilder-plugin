---
title: "Bounded Context Canvas — architect"
status: draft
type: architecture
id: BCC-ARCHITECT-001
last_verified: 2026-12-20
owner: bjoerns
related:
  - ../../../../plugins/architect/skills/architecture/references/standard.md
  - "docs/architecture/contexts/architect/boundary.yaml"
---

# Bounded Context Canvas — architect

> Documents `plugins/architect` to the [Architecture Documentation Standard](../../standard.md). Grounded in code as of 2026-12-20 (commit `30e1d08`). Full treatment. The plugin holds one skill, five commands, and four scripts.

## 1. Name & purpose

**Architect** (`architect`). It helps an engineer decide and govern one repository. Seven modes run through one skill: design, review, maintenance, decisions, describe, debug, and options. It reads the session's own repo and writes judgment into `docs/architecture/`. It does not narrate merged PRs, serve the viewer, or build code.

## 2. Strategic classification

- **Core domain.** It holds the design judgment of the family: interview, challenge, draft, and review.
- **Model trait:** a skill with modes. Commands are thin. Judgment lives in 15 top-level reference files, plus the books, corpus, reports, stacks, and templates folders. Four scripts only check, score, and convert.

## 3. Ubiquitous language

| Term | Meaning inside this context |
|------|-----------------------------|
| [**Design**](../../../../DDD-VOCABULARY.md#design) | The `/architect:design` mode. It interviews, explores, challenges, and drafts. |
| [**a design**](../../../../DDD-VOCABULARY.md#a-design) | The `docs/architecture/designs/<name>/` directory the mode writes. |
| [**Architect review mode**](../../../../DDD-VOCABULARY.md#architect-review-mode) | The `/architect:review` self-only audit. It is not PR review mode. |
| [**Bounded context**](../../../../DDD-VOCABULARY.md#bounded-context) | A `canvas.md` and `boundary.yaml` pair that describe mode writes. |
| [**Stale boundary**](../../../../DDD-VOCABULARY.md#stale-boundary) | A context whose `verified_at` commit is missing or older than a change under its path. |
| [**Inquiry**](../../../../DDD-VOCABULARY.md#inquiry) | One question that options mode raises, with evidence and alternatives. |
| [**Runtime architecture diagram**](../../../../DDD-VOCABULARY.md#runtime-architecture-diagram) | The inline SVG that `check_design_svg.py` validates. |
| [**Vocabulary bootstrap**](../../../../DDD-VOCABULARY.md#vocabulary-bootstrap) | The design stage 1 step that loads or seeds the glossary. |
| [**Draft review**](../../../../DDD-VOCABULARY.md#draft-review) | The stage 6 reviewer pass over a draft (ADR-0036). |
| [**Self**](../../../../DDD-VOCABULARY.md#self) | The session's own checkout. It is the only target of every architect mode. |

## 4. Business / capability decisions (what it owns)

- The seven modes and their procedures, including the stage gates of design mode.
- The ADR schema, the decision states, and the ADR templates (`references/decision-records.md`).
- The review corpus, the scoring script, and the founder and technical report templates.
- The describe procedure and the two context templates.
- The check scripts for the design diagram and the options report.
- It does **not** own: the bundle shape, the viewer, PR narration, or the build loop. It does not own the shared scripts it runs.

## 5. Inbound communication (consumers)

| Consumer | Via |
|----------|-----|
| An engineer | `/architect:design`, `review`, `maintenance`, `debug`, `options` |
| The pr plugin | `Skill("architect:architecture")` for decisions mode and `describe <district>` |
| The implement plugin | `commands/debug.md` line 26 calls the debug mode as `Skill("architecture", args="debug $ARGUMENTS")`, without the `architect:` prefix |
| The umbrella plugin | `skills/cobuilder-full/SKILL.md` routes by the command names `/architect:design`, `review`, `maintenance`, `debug`, and `options` |

## 6. Outbound communication (dependencies + integration pattern)

| Depends on | Integration pattern |
|------------|--------------------|
| shared | Conformist. Runs `build_index`, `migrate_bundle`, `prose_budget`, `boundary_check`, `habit_smells`, `structure_evidence`, and `tracker` by `uv run`. It names `verify_bundle` and `validate_decision_state` in prose only. No Python import. |
| artifact | Open host service. `Skill("cobuilder-artifacts", args="view")` serves the bundle and gives the review link. |
| pr | **SMELL.** Design mode reads the odyssey skill's `SKILL.md` and five reference files by name. See Recorded smells. |

## 7. Public interface (what it publishes)

The five commands, the seven modes of `Skill("architect:architecture")`, and the scripts `check_design_svg.py` and `check_options_report.py`. It matches `boundary.yaml` `public_interface`. The plugin does not publish the `mermaid` and `ste-writing` skills. It only reaches their files through the shared symlink.

## 8. Owned data / state

- `docs/architecture/{adr,designs,contexts,review,options}/` and `INVENTORY.md`, as authored source.
- `DDD-VOCABULARY.md`, edited by design mode.
- Workflow state, which design mode writes only through `shared/tracker.py`. The tracker owns that state.
- No bundle data. The bundle belongs to the pr and shared contexts, and `build_index.py` writes the index.

---

## C2 — Container diagram

```mermaid
flowchart TB
    eng["Engineer"]
    harness["Claude Code harness"]
    subgraph arch["architect plugin"]
        cmds["commands: 5 dispatchers"]
        skill["skills/architecture<br/>7 modes + 15 references"]
        scr["scripts: 4 (3 check or score, 1 convert)"]
        link["shared symlink"]
    end
    shared["shared context<br/>build_index, tracker, ..."]
    art["artifact plugin<br/>cobuilder-artifacts"]
    pr["pr plugin<br/>odyssey skill"]
    docs[("docs/architecture/")]

    eng --> harness
    harness --> cmds
    cmds -->|Skill call| skill
    skill -->|uv run| scr
    skill -->|uv run| link
    link --> shared
    skill -->|Skill call| art
    skill -->|writes| docs
    skill -.->|SMELL: reads files by name| pr
    pr -->|Skill call: decisions, describe| skill
```

## C3 — Component diagram

```mermaid
flowchart LR
    cmd["commands/*.md"]
    subgraph sk["skills/architecture"]
        main["SKILL.md<br/>mode router"]
        refs["references/*.md<br/>judgment"]
        tmpl["references/templates<br/>canvas, boundary, ADR"]
    end
    svg["check_design_svg.py"]
    opt["check_options_report.py"]
    score["compute_scores.py"]
    sh["shared/ via symlink"]
    ody["pr: odyssey references"]

    cmd --> main
    main --> refs
    refs --> tmpl
    main --> svg
    main --> opt
    main --> score
    main -->|uv run| sh
    refs -.->|SMELL| ody
```

**Key invariant(s) (encoded in `boundary.yaml`):** The four scripts import neither shared nor a sibling plugin. Each command makes one `Skill("architecture")` call. No agents and no hooks ship here (ADR-0025). The plugin names no path of another plugin, except the odyssey file names that smell 1 records.

## Recorded smells (→ ADR candidates)

1. **Design mode reads the pr plugin's odyssey skill by file.** `references/design-mode.md` has 10 mentions, `SKILL.md` has 8 (Hub resolution at line 90, PR review mode step 4 at line 169, `baseline-derivation.md` at line 429), and `references/decision-records.md` has 1 (an ADR example, not a read). The reads name `interview-guide.md`, `review-mode.md`, `pr-description-template.md`, `decision-records-lite.md`, and `baseline-derivation.md`. The pr plugin is not in the architect manifest, so the files may not exist. ADR candidate: move the shared text to `shared/`.
2. **Unprefixed cross-plugin Skill names.** architect calls `Skill("cobuilder-artifacts")` with no `artifact:` prefix, and `Skill("ste-writing")` with no prefix. The pr plugin prefixes its calls. The implement plugin has the same smell in its `debug` command. Low risk, but the form should match.
3. **A wrong location in the scope text.** `skills/architecture/SKILL.md` line 37 says the narrated PR story "lives in the `odyssey` skill in this plugin". The odyssey skill lives in the pr plugin. The sentence needs a fix, and this record does not fix it.
4. **The pr plugin cites architect files by name.** The pr `decision-records-lite.md`, `adr-template.md`, and `review-mode.md` name the architecture skill's `references/decision-records.md` and `templates/adr-template.md`. The pr manifest lists only `artifact`, yet pr calls `Skill("architect:architecture")`. This is the inbound half of smell 1. The pr record owns it.

## Governing decisions

ADR-0011 (design mode), ADR-0015 (self-only modes), ADR-0035 (options proposes, design decides), and ADR-0036 (design runtime structure, contracts, draft review). ADR-0011 and ADR-0015 carry `maps_to.unanchored: true`. ADR-0035 and ADR-0036 anchor to `cobuilder-packaging`. So `governed_by` here stays empty. See the packaging record for the re-anchor candidate.
