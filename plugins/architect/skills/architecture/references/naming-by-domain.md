---
title: Naming by Domain
description: One-page rules for naming folders, files, modules, and classes in a design, by glossary term or result, never by technical role.
status: active
---

# Naming by Domain

A name tells a reader what the code gives, not what kind of code it is. This page sums up the naming rules of the DDD books. Read the books for depth.

## The rule

A folder, file, module, or class name does one of two things:

1. It uses a term of its bounded context from `DDD-VOCABULARY.md`.
2. It states the result of the file, such as `stop_brief` or `score_split`.

It never names a technical role. Reject these names: `models`, `utils`, `helpers`, `common`, `core`, `shared` (as a dump), `manager`, `runner`, `processor`, `handler`, `config`, `pipeline`, `detect`, `records`, `data`, `info`.

## Supporting rules

- Organize modules by the meaning of the model and by bounded-context ownership, not by technical layer.
- Keep concepts that change together in one module. Split a module when its concepts change for different reasons.
- One concept has one name inside a context. One name never carries two meanings.
- Rename code when the understanding of the domain improves. Do not keep the old name.
- A foreign term does not leak in. Translate it at the edge into the local term.
- A generic `core`, `shared`, or utility folder is an escape hatch. Split it by use case or by owner (Clean Architecture).
- A split that spreads one reason to change over more files only passes a size limit. It does not improve the names.

## Apply it in design mode

For each new or changed folder and file in the layout of a design:

1. Write one line that states its result, in the form "gives X to Y".
2. Choose a glossary term for the name when one fits.
3. If the name is a new term, add it to `DDD-VOCABULARY.md` with the stage 5 vocabulary step.
4. If you rejected a generic name, record it under `_Avoid_` on the entry that won.
5. If you cannot write the result line, the file has no single result. Split it first.

## Structure signals

A `generic-name` finding and a `twin-name` finding point at names to fix. The generic name hides the result. Twin names show one concept under two names, or two concepts under one name. Judge them with `structure-review.md`, and name the fix with this page.

## Example

|Generic name|Outcome name|
|---|---|
|`detect.py`|`host_transcript_dialect.py`|
|`models.py`|`stop_brief.py`|
|`runner.py`|`score_split.py`|
|`pipeline.py`|`read_session.py`|
|`calibration.py`|`program_scores.py`|

## Sources

All paths are under `references/books/`.

- `domain-driven-design.md`: "Ubiquitous Language", "Associations and Modules".
- `implementing-domain-driven-design.mini.md`: the module and naming rules.
- `clean-architecture.mini.md`: the rule on generic `core` and `shared` folders.
- `../corpus/principles/python/003_readability_naming.yaml`: the Python naming principle.
