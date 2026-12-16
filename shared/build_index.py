#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["pyyaml"]
# ///
"""Compile every authored record into the self-bundle record index.

SELF-ONLY. Do not "fix" this later to accept a foreign bundle.

Source is the authored tree under ``<repo>/docs/`` plus the blind acceptance
rubrics under ``<repo>/.cobuilder/rubrics/`` and the bundle's own
``inventory.yaml`` and ``data/story.json``. Destination is always
``<repo>/.cobuilder-architect/self/data/`` (``index.json`` and ``index.js``).

This script replaces ``build_adrs.py`` and ``build_designs.py``. It does not
sit beside them. It writes the same ``adrs.json``, ``adrs.js``, and
``designs.js`` projections those two scripts used to write, so the viewer's
existing Decisions and Designs rendering keeps working unchanged, and it
also writes the new ``index.json`` and ``index.js`` that carry every entity
with a stable id. A later slice retires the ``adrs.js`` and ``designs.js``
globals once the viewer reads the index directly. See ADR-0018.

This is a full rebuild every run, not a merge into a prior ``index.json``.
It scans every source document on disk each time, the same way
``build_adrs.py`` rebuilt ``adrs.js`` from every ``ADR-*.md`` file.

The joins between entities (``adr_to_pull_request``, ``slice_to_epic``,
``district_uncovered``, and the freshness block) are out of scope. A later
slice adds them. This script emits entities only.

If ``--bundle-dir`` is given and is not the self directory, refuse and exit
1. Never write into a foreign fixture.

Usage:
    uv run build_index.py
    uv run build_index.py --repo <path>
    uv run build_index.py --bundle-dir <repo>/.cobuilder-architect/self
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import validate_decision_state as vds  # noqa: E402
from _bundle_meta import (  # noqa: E402
    DESIGN_STAGES,
    read_plugin_name,
    read_plugin_version,
    require_compatible,
    stamp_generator,
)
import prose_budget  # noqa: E402
from index_seal import seal_open_rubrics  # noqa: E402
import portfolio_fold  # noqa: E402
import slice_hours  # noqa: E402
import slice_table  # noqa: E402
import gate_status  # noqa: E402
from tracker_port import projector, reader  # noqa: E402

# Bumped to 1.4 when the index gained the "rubric" entity kind and the
# .cobuilder/rubrics tracked subtree. Bumped to 1.6 for the "slice_hours" kind
# and for rubric bodies that stay empty until the slice closes. Bumped to 1.7 for the
# "portfolio" kind and for the epic states in joins.epic_status. It also holds the
# null stage: a design with no stage and an unread store has stage null and
# stage_source "unread". Nothing gates
# on this value; it names the shape for a reader, the way the module docstring
# names the sources.
INDEX_SCHEMA_VERSION = "1.7"

SELF_BUNDLE = Path(".cobuilder-architect") / "self"
ADR_SOURCE_SUBDIR = Path("docs") / "architecture" / "adr"
DESIGN_SOURCE_SUBDIR = Path("docs") / "architecture" / "designs"
CONTEXT_SOURCE_SUBDIR = Path("docs") / "architecture" / "contexts"
PLANS_SOURCE_SUBDIR = Path("docs") / "plans"
RUBRICS_SOURCE_SUBDIR = Path(".cobuilder") / "rubrics"

ADR_FILENAME_RE = re.compile(r"^(ADR-\d{4})(?:-.*)?\.md$")
TITLE_PREFIX_RE = re.compile(r"^ADR-\d{4}\s+[—–-]\s+(.*)$")
RUBRIC_FILENAME_RE = re.compile(r"^slice-(\d+)\.md$")


# --------------------------------------------------------------------------
# repo resolution
# --------------------------------------------------------------------------


def resolve_repo(repo_arg: str | None) -> Path:
    target = repo_arg or "."
    try:
        out = subprocess.check_output(
            ["git", "-C", target, "rev-parse", "--show-toplevel"],
            text=True,
            stderr=subprocess.PIPE,
        ).strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        print(
            f"error: '{target}' is not inside a git repository.\n"
            "remediation: run from inside a git checkout, or pass --repo <path-to-git-repo>",
            file=sys.stderr,
        )
        sys.exit(1)
    return Path(out)


def jsonable(value):
    """Coerce YAML types that json.dumps cannot emit (dates, mostly)."""
    if isinstance(value, dict):
        return {str(k): jsonable(v) for k, v in value.items()}
    if isinstance(value, list):
        return [jsonable(v) for v in value]
    if isinstance(value, dt.datetime):
        return value.date().isoformat()
    if isinstance(value, dt.date):
        return value.isoformat()
    return value


# --------------------------------------------------------------------------
# ADRs — feeds both the "adr" index entity and the legacy adrs.js projection
# --------------------------------------------------------------------------

ADR_VIEWER_KEYS = (
    "id",
    "title",
    "state",
    "source_pr",
    "problem",
    "decision",
    "alternatives",
    "forces",
    "delivers",
    "body",
)
ADR_EXTRA_KEYS = ("maps_to", "approved_by", "history", "provenance", "related")


def split_frontmatter(text: str) -> tuple[dict | None, str]:
    """Return (frontmatter, body). Body is the markdown after the closing ---."""
    fm = vds.parse_frontmatter(text)
    lines = text.splitlines()
    try:
        start = lines.index("---")
        end = lines.index("---", start + 1)
    except ValueError:
        return fm, ""
    body = "\n".join(lines[end + 1 :])
    if body.startswith("\n"):
        body = body[1:]
    if text.endswith("\n") and body and not body.endswith("\n"):
        body += "\n"
    return fm, body


def adr_title(fm: dict) -> str:
    name = fm.get("name")
    if isinstance(name, str) and name.strip():
        return name
    title = fm.get("title") or ""
    match = TITLE_PREFIX_RE.match(str(title))
    return match.group(1) if match else str(title)


def project_adr_record(fm: dict, body: str) -> dict:
    record = {
        "id": fm.get("id"),
        "title": adr_title(fm),
        "state": fm.get("state"),
        "source_pr": fm.get("source_pr"),
        "problem": fm.get("problem"),
        "decision": fm.get("decision"),
        "alternatives": jsonable(fm.get("alternatives")),
        "forces": jsonable(fm.get("forces")),
        "delivers": jsonable(fm.get("delivers")),
        "body": body,
    }
    for key in ADR_EXTRA_KEYS:
        if key in fm and fm[key] not in (None, ""):
            record[key] = jsonable(fm[key])
    return record


def discover_adr_files(adr_dir: Path) -> list[Path]:
    if not adr_dir.is_dir():
        return []
    return sorted(p for p in adr_dir.glob("ADR-*.md") if p.is_file())


def collect_adrs(repo: Path) -> tuple[list[dict], dict[str, dict], list[str]]:
    """Read every ADR-*.md file.

    Returns (index_entities, viewer_records_by_id, failures). The index
    entity is a small subset of fields. The viewer record is the full
    projection ``adrs.js`` used to carry.
    """
    adr_dir = repo / ADR_SOURCE_SUBDIR
    found = discover_adr_files(adr_dir)
    failures: list[str] = []
    viewer_records: dict[str, dict] = {}
    for path in found:
        rel = path.relative_to(repo) if path.is_relative_to(repo) else path
        match = ADR_FILENAME_RE.match(path.name)
        if not match:
            failures.append(f"{rel}: filename must be ADR-NNNN-<slug>.md")
            continue
        try:
            text = path.read_text()
        except OSError as exc:
            failures.append(f"{rel}: could not read file: {exc}")
            continue
        try:
            fm, body = split_frontmatter(text)
        except RuntimeError as exc:
            failures.append(f"{rel}: {exc}")
            continue
        if fm is None:
            failures.append(f"{rel}: no parseable YAML frontmatter")
            continue
        failures.extend(vds.validate_record(fm, str(rel)))
        rid = str(fm.get("id") or "")
        expected = match.group(1)
        if rid and rid != expected:
            failures.append(f"{rel}: `id` {rid!r} does not match filename prefix {expected!r}")
        if rid in viewer_records:
            failures.append(f"{rel}: duplicate id {rid!r}")
            continue
        if rid:
            viewer_records[rid] = project_adr_record(fm, body)

    entities = [
        {"id": rid, "title": rec.get("title"), "state": rec.get("state")}
        for rid, rec in sorted(viewer_records.items())
    ]
    return entities, viewer_records, failures


# --------------------------------------------------------------------------
# Designs and epics — feeds "design" + "epic" entities and designs.js
# --------------------------------------------------------------------------

GOAL_FIELDS = (
    "name",
    "title",
    "created",
    "outcome",
    "done_when",
    "abort_if",
    "min_work",
    "limits",
    "epics",
    "stage",
    "supersedes",
    "adr",
    "adrs",
    "rounds",
)
EPIC_FIELDS = ("id", "slug", "outcome")
INTENT_FIELDS = ("problem", "approach", "alternatives")
ASSESSMENT_FIELDS = ("verdict", "findings")
PROGRAM_DESIGN_FIELDS = ("id", "feature_slug", "gate", "title", "body_md", "approved_date", "source_path")
EPIC_DESIGN_FIELDS = ("id", "epic_id", "feature_slug", "title", "body_md", "approved_date", "source_path")
RUBRIC_FIELDS = ("id", "feature_slug", "n", "title", "body_md", "source_path")


def discover_goal_files(designs_dir: Path) -> list[Path]:
    if not designs_dir.is_dir():
        return []
    return sorted(p for p in designs_dir.glob("*/goal.json") if p.is_file())


def load_json(path: Path) -> tuple[object | None, str | None]:
    try:
        text = path.read_text()
    except OSError as exc:
        return None, f"could not read file: {exc}"
    try:
        return json.loads(text), None
    except json.JSONDecodeError as exc:
        return None, f"invalid JSON: {exc}"


def project_fields(source: dict, fields: tuple[str, ...]) -> dict:
    out: dict = {}
    for key in fields:
        if key in source:
            out[key] = source[key]
    for key in sorted(source):
        if key not in out:
            out[key] = source[key]
    return out


def project_epics(raw) -> tuple[list | None, str | None]:
    if raw is None:
        return [], None
    if not isinstance(raw, list):
        return None, "`epics` must be an array"
    projected: list[dict] = []
    for i, item in enumerate(raw):
        if not isinstance(item, dict):
            return None, f"`epics[{i}]` must be an object"
        epic_id = item.get("id")
        if not isinstance(epic_id, str) or not epic_id.strip():
            return (
                None,
                "`epics[%d]` must carry a non-empty `id` so it joins to the slice table" % i,
            )
        projected.append(project_fields(item, EPIC_FIELDS))
    return projected, None


def project_string_list(raw, key: str) -> tuple[list | None, str | None]:
    if raw is None:
        return [], None
    if not isinstance(raw, list):
        return None, f"`{key}` must be an array of strings"
    for i, item in enumerate(raw):
        if not isinstance(item, str) or not item.strip():
            return None, f"`{key}[{i}]` must be a non-empty string"
    return raw, None


def project_goal(raw: object, rel: Path) -> tuple[dict | None, list[str]]:
    if not isinstance(raw, dict):
        return None, [f"{rel}: goal.json must be an object"]
    failures: list[str] = []
    name = raw.get("name")
    outcome = raw.get("outcome")
    if not isinstance(name, str) or not name.strip():
        failures.append(f"{rel}: `name` is required")
    if not isinstance(outcome, str) or not outcome.strip():
        failures.append(f"{rel}: `outcome` is required")
    for key in ("done_when", "abort_if"):
        if key in raw and raw[key] is not None:
            value, error = project_string_list(raw[key], key)
            if error:
                failures.append(f"{rel}: {error}")
    stage = raw.get("stage")
    if stage is not None and stage not in DESIGN_STAGES:
        failures.append(
            f"{rel}: `stage` must be one of {', '.join(DESIGN_STAGES)} (got {stage!r}). "
            "The Work board shows no design with any other stage."
        )
    epics, epic_error = project_epics(raw.get("epics"))
    if epic_error:
        failures.append(f"{rel}: {epic_error}")
    if failures:
        return None, failures
    goal = project_fields(raw, GOAL_FIELDS)
    goal["epics"] = epics
    return goal, []


def project_intent(raw: object, rel: Path) -> tuple[dict | None, str | None]:
    if not isinstance(raw, dict):
        return None, f"{rel}: intent.json must be an object"
    return project_fields(raw, INTENT_FIELDS), None


def project_assessment(raw: object, rel: Path) -> tuple[dict | None, str | None]:
    if not isinstance(raw, dict):
        return None, f"{rel}: assessment.json must be an object"
    assessment = project_fields(raw, ASSESSMENT_FIELDS)
    findings = assessment.get("findings")
    if findings is None:
        return assessment, None
    if not isinstance(findings, list):
        return None, f"{rel}: `findings` must be an array"
    projected_findings: list = []
    for i, item in enumerate(findings):
        if not isinstance(item, dict):
            return None, f"{rel}: `findings[{i}]` must be an object"
        finding: dict = {}
        if "kind" in item:
            finding["kind"] = item["kind"]
        for key in item:
            if key not in finding:
                finding[key] = item[key]
        projected_findings.append(finding)
    assessment["findings"] = projected_findings
    return assessment, None


def compile_design_diagrams(diagrams_dir: Path) -> dict[str, str]:
    """Compile a design's diagrams into the record's diagrams dict (ADR-0036).

    The numeric keys "1".."3" come from the mermaid narrative levels. The named
    key "runtime" comes from the authored runtime-architecture.svg. A file that
    is absent or empty yields no key: the record omits it and the viewer shows
    nothing, exactly as the pr_draft block behaves.
    """
    diagrams: dict[str, str] = {}
    if not diagrams_dir.is_dir():
        return diagrams
    for level in (1, 2, 3):
        mmd = diagrams_dir / f"level-{level}.mmd"
        if mmd.is_file():
            text = mmd.read_text()
            if text.strip():
                diagrams[str(level)] = text
    runtime = diagrams_dir / "runtime-architecture.svg"
    if runtime.is_file():
        text = runtime.read_text()
        if text.strip():
            diagrams["runtime"] = text
    return diagrams


def attach_authored_file(record: dict, path: Path, key: str) -> None:
    """Stamp an authored markdown file onto the record under `key` when non-empty."""
    if path.is_file():
        text = path.read_text()
        if text.strip():
            record[key] = text


def display_path(repo: Path, path: Path) -> Path:
    """Return `path` relative to the repo when it lies inside it."""
    return path.relative_to(repo) if path.is_relative_to(repo) else path


def attach_projected_file(
    record: dict, repo: Path, path: Path, slot: tuple[str, Callable], failures: list[str]
) -> None:
    """Load an optional JSON file beside a goal, project it, and stamp it on the record."""
    key, project = slot
    if not path.is_file():
        return
    rel = display_path(repo, path)
    raw, error = load_json(path)
    if error:
        failures.append(f"{rel}: {error}")
        return
    projected, shape_failure = project(raw, rel)
    if shape_failure:
        failures.append(shape_failure)
    elif projected is not None:
        record[key] = projected


def attach_narrative(record: dict, repo: Path, path: Path, failures: list[str]) -> None:
    """Stamp the optional narrative.json object on the record."""
    if not path.is_file():
        return
    rel = display_path(repo, path)
    raw, error = load_json(path)
    if error:
        failures.append(f"{rel}: {error}")
    elif not isinstance(raw, dict):
        failures.append(f"{rel}: narrative.json must be an object")
    else:
        record["narrative"] = raw


def design_viewer_record(repo: Path, design_dir: Path, goal: dict, failures: list[str]) -> dict:
    """Build the viewer record of one design from its goal and the files beside it."""
    record: dict = {"goal": goal}
    attach_projected_file(record, repo, design_dir / "intent.json", ("intent", project_intent), failures)
    attach_projected_file(record, repo, design_dir / "assessment.json", ("assessment", project_assessment), failures)
    attach_narrative(record, repo, design_dir / "narrative.json", failures)

    diagrams = compile_design_diagrams(design_dir / "diagrams")
    if diagrams:
        record["diagrams"] = diagrams

    # The pull-request draft ("pr_draft") and the contracts page ("contracts",
    # ADR-0036) are authored markdown files that accompany a design. The
    # viewer reads them to populate their sections. A design without a file
    # simply omits the key; do not invent a placeholder.
    for filename, key in (("pr-draft.md", "pr_draft"), ("contracts.md", "contracts")):
        attach_authored_file(record, design_dir / filename, key)
    return record


def design_epic_entities(design_id: str, goal: dict, tracker_epics: dict) -> list[dict]:
    """Return the epic entities of one design, with branch, pr, and state from the tracker."""
    entities: list[dict] = []
    for epic in goal.get("epics") or []:
        epic_id = epic.get("id")
        if not epic_id:
            continue
        held = tracker_epics.get(f"{design_id}/{epic_id}")
        held_env = held.envelope if held is not None else {}
        entities.append(
            {
                "id": f"{design_id}/{epic_id}",
                "design": design_id,
                "epic_id": epic_id,
                "branch": held_env.get("branch"),
                "pr": held_env.get("pr"),
                "state": held.lifecycle if held is not None else None,
                "note": epic.get("note"),
                "title": held.title if held is not None else None,
            }
        )
    return entities


def resolve_design_stage(
    design_id: str, goal_stage: object, snapshot: reader.TrackerSnapshot, warnings: list[str]
) -> tuple[str | None, str]:
    """Resolve one design's stage: the tracker program first, then the goal stage.

    Returns (stage, stage_source). A stage outside DESIGN_STAGES raises
    ValueError with the source and the value; the caller reports it as a
    failure. No stage anywhere also raises ValueError, and its message names
    the call that sets the stage. With an unreadable store (the listing call
    failed), no stage anywhere returns (None, "unread") and the build goes on.
    A data fault in a readable store does not give "unread".
    """
    tracker_record = snapshot.programs.get(design_id)
    tracker_stage = tracker_record.envelope.get("stage") if tracker_record else None
    if tracker_stage is not None:
        if tracker_stage not in DESIGN_STAGES:
            raise ValueError(f"the tracker stage of design {design_id} is not a design stage (got {tracker_stage!r})")
        if goal_stage is not None:
            if goal_stage not in DESIGN_STAGES:
                raise ValueError(
                    f"the goal.json stage of design {design_id} is not a design stage (got {goal_stage!r})"
                )
            if goal_stage != tracker_stage:
                warnings.append(
                    f"stage drift: design {design_id} holds {tracker_stage!r} in the tracker "
                    f"and {goal_stage!r} in goal.json; the tracker wins"
                )
        return str(tracker_stage), "tracker"
    if goal_stage is not None:
        if goal_stage not in DESIGN_STAGES:
            raise ValueError(f"the goal.json stage of design {design_id} is not a design stage (got {goal_stage!r})")
        return str(goal_stage), "goal"
    if snapshot.error_kind == "unreadable":
        return None, "unread"
    raise ValueError(
        f"design {design_id} holds no stage. Run "
        f"`tracker.py set-program-stage {design_id} backlog --plans-dir docs/plans` to set one."
    )


def collect_designs(
    repo: Path,
    snapshot: reader.TrackerSnapshot | None = None,
    warnings: list[str] | None = None,
) -> tuple[list[dict], list[dict], dict[str, dict], list[str]]:
    """Read every design directory.

    Returns (design_entities, epic_entities, viewer_records_by_name, failures).
    An epic id is scoped as ``<design>/<epic-id>``, because a bare epic id
    such as ``E1`` repeats across designs. With no snapshot the callers that
    predate the snapshot read the tracker themselves. Stage-drift and
    unreadable-tracker notes go onto ``warnings`` when the caller gives one.
    """
    designs_dir = repo / DESIGN_SOURCE_SUBDIR
    found = discover_goal_files(designs_dir)
    failures: list[str] = []
    if warnings is None:
        warnings = []
    viewer_records: dict[str, dict] = {}
    design_entities: list[dict] = []
    epic_entities: list[dict] = []
    # An epic's branch, pr, and state live in the tracker. A missing record or key reads as null.
    tracker_epics = snapshot.epics if snapshot is not None else reader.epic_records(repo)
    tracker_error = snapshot.error if snapshot is not None else None
    if tracker_error:
        warnings.append(
            f"the tracker could not be read: {tracker_error}. "
            'To repair it, follow the section "Unreadable store" in tracker-adapter-beads.md'
        )

    for path in found:
        design_id = path.parent.name
        rel = display_path(repo, path)
        raw, error = load_json(path)
        if error:
            failures.append(f"{rel}: {error}")
            continue
        goal, goal_failures = project_goal(raw, rel)
        failures.extend(goal_failures)
        if goal is None:
            continue
        name = goal["name"]
        if name in viewer_records:
            failures.append(f"{rel}: duplicate name {name!r}")
            continue

        viewer_records[name] = design_viewer_record(repo, path.parent, goal, failures)
        try:
            stage, stage_source = resolve_design_stage(design_id, goal.get("stage"), snapshot, warnings)
        except ValueError as error:
            failures.append(f"{rel}: {error}")
            continue
        design_entities.append(
            {
                "id": design_id,
                "name": name,
                "outcome": goal.get("outcome"),
                "stage": stage,
                "stage_source": stage_source,
            }
        )
        epic_entities.extend(design_epic_entities(design_id, goal, tracker_epics))

    # A warning stays a warning: the caller prints it, and it never fails the build.
    return design_entities, epic_entities, viewer_records, failures


# --------------------------------------------------------------------------
# Contexts and boundary rules — feeds "context" + "boundary_rule" entities
# --------------------------------------------------------------------------

BOUNDARY_RULE_KINDS = {
    "forbidden_dependencies": "forbidden-dependency",
    "modules": "module-invariant",
    "context_map": "context-map",
}


def discover_boundary_files(contexts_dir: Path) -> list[Path]:
    if not contexts_dir.is_dir():
        return []
    return sorted(p for p in contexts_dir.glob("*/boundary.yaml") if p.is_file())


def collect_contexts(repo: Path) -> tuple[list[dict], list[dict], list[str]]:
    """Read every ``boundary.yaml``.

    Returns (context_entities, boundary_rule_entities, failures). A boundary
    rule id is ``<context>/<kind>/<n>``, one per entry in each of the three
    rule lists a boundary record may carry.
    """
    contexts_dir = repo / CONTEXT_SOURCE_SUBDIR
    found = discover_boundary_files(contexts_dir)
    failures: list[str] = []
    context_entities: list[dict] = []
    rule_entities: list[dict] = []

    for path in found:
        context_id = path.parent.name
        rel = path.relative_to(repo) if path.is_relative_to(repo) else path
        try:
            raw = yaml.safe_load(path.read_text())
        except (OSError, yaml.YAMLError) as exc:
            failures.append(f"{rel}: could not read boundary.yaml: {exc}")
            continue
        if not isinstance(raw, dict):
            failures.append(f"{rel}: boundary.yaml must be a mapping")
            continue

        verifies = raw.get("verifies")
        if not isinstance(verifies, list):
            verifies = []
        context_entities.append(
            {
                "id": context_id,
                "name": raw.get("name"),
                "path": raw.get("path"),
                "verifies": [str(v) for v in verifies],
            }
        )

        for source_key, kind in BOUNDARY_RULE_KINDS.items():
            rules = raw.get(source_key)
            if not isinstance(rules, list):
                continue
            for n, rule in enumerate(rules, start=1):
                rule_entities.append(
                    {
                        "id": f"{context_id}/{kind}/{n}",
                        "context": context_id,
                        "kind": kind,
                        "detail": jsonable(rule),
                    }
                )

    return context_entities, rule_entities, failures


# --------------------------------------------------------------------------
# Districts — feeds "district" entities, from the bundle's own inventory.yaml
# --------------------------------------------------------------------------


def collect_districts(bundle_dir: Path) -> tuple[list[dict], list[str]]:
    inventory_path = bundle_dir / "inventory.yaml"
    if not inventory_path.is_file():
        return [], []
    try:
        raw = yaml.safe_load(inventory_path.read_text())
    except (OSError, yaml.YAMLError) as exc:
        return [], [f"{inventory_path}: could not read inventory.yaml: {exc}"]
    if not isinstance(raw, dict):
        return [], [f"{inventory_path}: inventory.yaml must be a mapping"]
    rows = raw.get("contexts")
    if not isinstance(rows, list):
        return [], []
    entities = []
    for row in rows:
        if not isinstance(row, dict) or not row.get("id"):
            continue
        entities.append(
            {
                "id": row["id"],
                "label": row.get("label"),
                "paths": row.get("paths"),
            }
        )
    return entities, []


# --------------------------------------------------------------------------
# Slices — feeds "slice" entities, from docs/plans/<feature>/04-slices.md
# --------------------------------------------------------------------------
#
# The gate-line regex that used to sit beside STATUS_SLICE_RE moved into
# shared/gate_status.py, the one parser of a 00-status.md gate block. Its
# resolve_feature_gates() and _gate_2b_state() read the block from there.


# Slice entities come from the tracker adapter that .cobuilder/tracker.yaml names.
# With no tracker config, the files adapter reads each 04-slices.md table and its
# 00-status.md checkbox lines. The projector shapes each slice.
# STATUS_SLICE_RE lives in tracker_port/files.py.
def collect_slices(repo: Path, snapshot: reader.TrackerSnapshot | None = None) -> tuple[list[dict], list[str]]:
    if snapshot is None:
        records, conflicts = reader.slice_records(repo)
    else:
        records = list(snapshot.slices.values())
        conflicts = []
    failures = [f"{conflict['plan']}: {conflict['reason']}" for conflict in conflicts]
    return projector.slice_entities(records), failures


# --------------------------------------------------------------------------
# Gate documents — feeds "program_design" + "epic_design" entities, from
# docs/plans/<slug>/03-program-design.md and epic-<id>-design.md (ADR-0022)
# --------------------------------------------------------------------------

EPIC_DESIGN_FILENAME_RE = re.compile(r"^epic-(.+)-design\.md$")


def _extract_title(text: str, fallback: str) -> str:
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("# "):
            return stripped[2:].strip()
    return fallback


# Gate 1 and Gate 2 documents, projected with the program design's field set.
PLAN_DOC_FILES = (("product", "01-product.md"), ("architecture", "02-architecture.md"))
PLAN_DOC_GATES = {"product": 1, "architecture": 2, "program": 3}
GATE_DOC_KINDS = {"1": "product", "2": "architecture", "3": "program"}


def read_gate_doc(kind: str, feature_slug: str, epic_id: str | None, path: Path) -> dict | None:
    """Return one gate document row, or None when the file is not a readable file."""
    if not path.is_file():
        return None
    try:
        text = path.read_text()
    except OSError:
        return None
    return {"kind": kind, "feature_slug": feature_slug, "epic_id": epic_id, "path": path, "text": text}


def discover_plan_gate_docs(repo: Path) -> list[dict]:
    plans_dir = repo / PLANS_SOURCE_SUBDIR
    if not plans_dir.is_dir():
        return []
    found: list[dict] = []
    fixed_docs = (*PLAN_DOC_FILES, ("program", "03-program-design.md"))
    for slug_dir in sorted(p for p in plans_dir.iterdir() if p.is_dir()):
        feature_slug = slug_dir.name
        rows = [read_gate_doc(kind, feature_slug, None, slug_dir / filename) for kind, filename in fixed_docs]
        for epic_path in sorted(slug_dir.glob("epic-*-design.md")):
            match = EPIC_DESIGN_FILENAME_RE.match(epic_path.name)
            if match:
                rows.append(read_gate_doc("epic", feature_slug, match.group(1), epic_path))
        found.extend(row for row in rows if row is not None)
    return found


def project_program_design(
    feature_slug: str, path: Path, text: str, repo: Path, gate: int = 3
) -> dict:
    rel = path.relative_to(repo) if path.is_relative_to(repo) else path
    source = {
        "id": feature_slug,
        "feature_slug": feature_slug,
        "gate": gate,
        "title": _extract_title(text, feature_slug),
        "body_md": text,
        "approved_date": None,
        "source_path": str(rel),
    }
    return project_fields(source, PROGRAM_DESIGN_FIELDS)


def project_epic_design(epic_id: str, feature_slug: str, path: Path, text: str, repo: Path) -> dict:
    rel = path.relative_to(repo) if path.is_relative_to(repo) else path
    source = {
        "id": f"{feature_slug}/{epic_id}",
        "epic_id": epic_id,
        "feature_slug": feature_slug,
        "title": _extract_title(text, epic_id),
        "body_md": text,
        "approved_date": None,
        "source_path": str(rel),
    }
    return project_fields(source, EPIC_DESIGN_FIELDS)


def collect_plan_docs(repo: Path) -> dict[str, list[dict]]:
    """Project 01-product.md and 02-architecture.md, keyed by entity kind."""
    out: dict[str, list[dict]] = {"product_doc": [], "architecture_doc": []}
    for doc in discover_plan_gate_docs(repo):
        if doc["kind"] in ("product", "architecture"):
            out[f"{doc['kind']}_doc"].append(
                project_program_design(
                    doc["feature_slug"], doc["path"], doc["text"], repo,
                    gate=PLAN_DOC_GATES[doc["kind"]],
                )
            )
    return out


# --------------------------------------------------------------------------
# Slice rubrics — feeds "rubric" entities, from
# .cobuilder/rubrics/<slug>/slice-N.md
# --------------------------------------------------------------------------


def project_rubric(feature_slug: str, n: int, path: Path, text: str, repo: Path) -> dict:
    """One rubric entity. The id is ``<slug>/<n>``, the same id space the
    slice entity uses, so the viewer joins the two on a plain id comparison
    and no new join key exists. The title is the file's own heading with the
    ``Rubric:`` prefix dropped: the words after it name the slice's acceptance
    test, and a reader who already knows they are on the Rubrics page loses
    nothing by the prefix going.
    """
    rel = path.relative_to(repo) if path.is_relative_to(repo) else path
    title = _extract_title(text, f"Slice {n}")
    if title.startswith("Rubric:"):
        title = title[len("Rubric:"):].strip()
    source = {
        "id": f"{feature_slug}/{n}",
        "feature_slug": feature_slug,
        "n": n,
        "title": title,
        "body_md": text,
        "source_path": str(rel),
    }
    return project_fields(source, RUBRIC_FIELDS)


def collect_rubrics(repo: Path) -> list[dict]:
    """Read every ``.cobuilder/rubrics/<slug>/slice-N.md``.

    A repo with no rubrics directory projects an empty list, and a slice with
    no rubric file simply has no entity: the viewer states that absence in
    place rather than reading it as a passed gate. The directory also holds
    ``manifest.yaml`` and an ``evidence/`` subtree; the filename regex keeps
    both out, because neither is a rubric.
    """
    rubrics_dir = repo / RUBRICS_SOURCE_SUBDIR
    if not rubrics_dir.is_dir():
        return []
    entities: list[dict] = []
    for slug_dir in sorted(p for p in rubrics_dir.iterdir() if p.is_dir()):
        numbered: list[tuple[int, dict]] = []
        for path in slug_dir.glob("slice-*.md"):
            match = RUBRIC_FILENAME_RE.match(path.name)
            if not match:
                continue
            try:
                text = path.read_text()
            except OSError:
                continue
            n = int(match.group(1))
            numbered.append((n, project_rubric(slug_dir.name, n, path, text, repo)))
        numbered.sort(key=lambda pair: pair[0])
        entities.extend(entity for _, entity in numbered)
    return entities


def collect_gate_docs(repo: Path) -> tuple[list[dict], list[dict], list[str]]:
    failures: list[str] = []
    program_entities: list[dict] = []
    epic_entities: list[dict] = []
    for doc in discover_plan_gate_docs(repo):
        if doc["kind"] in ("product", "architecture"):
            continue
        if doc["kind"] == "program":
            program_entities.append(
                project_program_design(doc["feature_slug"], doc["path"], doc["text"], repo)
            )
        else:
            epic_entities.append(
                project_epic_design(doc["epic_id"], doc["feature_slug"], doc["path"], doc["text"], repo)
            )
    return program_entities, epic_entities, failures


def link_epic_design_docs(
    epic_entities: list[dict],
    slice_entities: list[dict],
    slice_to_epic: dict[str, str],
    epic_design_entities: list[dict],
) -> None:
    """Attach each epic design document to the epic entity it documents.

    Two id spaces meet here, and they do not agree by default. An epic
    entity id takes its scope from the design directory name, such as
    ``plugin-split/E1``. An epic design document id takes its scope from
    the plan slug, such as ``cobuilder-family/E1``. A design whose
    directory name differs from its plan slug therefore never matches on
    a plain id comparison.

    A slice entity carries its plan slug in ``feature``, and the
    ``slice_to_epic`` join maps that slice to a design-scoped epic id.
    Inverting the join gives the plan slug that advances each epic. The
    function rebuilds a candidate document id from that slug and the
    epic's own bare id.

    Each epic tries the direct match first. An epic whose design name
    equals its plan slug keeps the id it carries today.
    """
    design_doc_ids = {doc["id"] for doc in epic_design_entities}
    feature_by_slice = {s["id"]: s["feature"] for s in slice_entities}
    slugs_by_epic: dict[str, list[str]] = {}
    for slice_id, epic_id in slice_to_epic.items():
        feature = feature_by_slice.get(slice_id)
        if not feature:
            continue
        slugs = slugs_by_epic.setdefault(epic_id, [])
        if feature not in slugs:
            slugs.append(feature)
    for epic in epic_entities:
        if epic["id"] in design_doc_ids:
            epic["design_doc"] = epic["id"]
            continue
        bare_id = epic.get("epic_id")
        if not bare_id:
            continue
        for feature in slugs_by_epic.get(epic["id"], []):
            candidate = f"{feature}/{bare_id}"
            if candidate in design_doc_ids:
                epic["design_doc"] = candidate
                break


def _gate_2b_state(plan_dir: Path) -> str:
    """Read the Gate 2b state text from a plan's 00-status.md.

    Returns "n/a" when the file is absent, unreadable, or carries no Gate 2b
    line. The read goes through the one parser in gate_status, so a 2b block
    projects a clean state. Gate 2b is link-exempt today (GATES_WITHOUT_PAGE in
    verify_gate.py names it) and nothing renders a link for it, so the view
    half of the block is dropped here.
    """
    status_path = plan_dir / "00-status.md"
    if not status_path.is_file():
        return "n/a"
    try:
        text = status_path.read_text()
    except OSError:
        return "n/a"
    for step in gate_status.parse_status_gates(text):
        if step["n"] == "2b":
            return step["state"]
    return "n/a"


def discover_interaction_design_docs(repo: Path) -> list[dict]:
    """Project docs/plans/<slug>/interaction-design.md into entities.

    Mirrors discover_plan_gate_docs() under ADR-0022. Returns one entity per
    plan that carries the file, and an empty list when no plan carries it.
    The entity carries feature_slug, gate, title, state, source_path, and
    body_md. ``state`` is the Gate 2b state text from 00-status.md, and
    "n/a" when the plan carries no Gate 2b line.
    """
    plans_dir = repo / PLANS_SOURCE_SUBDIR
    if not plans_dir.is_dir():
        return []
    found: list[dict] = []
    for slug_dir in sorted(p for p in plans_dir.iterdir() if p.is_dir()):
        doc_path = slug_dir / "interaction-design.md"
        if not doc_path.is_file():
            continue
        try:
            text = doc_path.read_text()
        except OSError:
            continue
        feature_slug = slug_dir.name
        rel = doc_path.relative_to(repo) if doc_path.is_relative_to(repo) else doc_path
        found.append(
            {
                "feature_slug": feature_slug,
                "gate": "2b",
                "title": _extract_title(text, feature_slug),
                "state": _gate_2b_state(slug_dir),
                "source_path": str(rel),
                "body_md": text,
            }
        )
    return found


# --------------------------------------------------------------------------
# Pull requests — feeds "pull_request" entities, from the bundle's story.json
# --------------------------------------------------------------------------


def collect_pull_requests(bundle_dir: Path) -> tuple[list[dict], list[str]]:
    story_path = bundle_dir / "data" / "story.json"
    if not story_path.is_file():
        return [], []
    raw, error = load_json(story_path)
    if error:
        return [], [f"{story_path}: {error}"]
    if not isinstance(raw, dict):
        return [], [f"{story_path}: story.json must be an object"]
    timeline = raw.get("timeline")
    if not isinstance(timeline, list):
        return [], []
    entities = []
    for entry in timeline:
        if not isinstance(entry, dict) or entry.get("pr") is None:
            continue
        entities.append(
            {
                "id": entry["pr"],
                "title": entry.get("title"),
                "state": entry.get("status"),
                "commit": entry.get("commit"),
                "date": entry.get("date"),
            }
        )
    return entities, []


# --------------------------------------------------------------------------
# Publications — feeds "publication" entities, from exports/publish-manifest.json
# --------------------------------------------------------------------------


def collect_publications(bundle_dir: Path) -> tuple[list[dict], list[str]]:
    manifest_path = bundle_dir / "exports" / "publish-manifest.json"
    if not manifest_path.is_file():
        return [], []
    raw, error = load_json(manifest_path)
    if error:
        return [], [f"{manifest_path}: {error}"]
    if not isinstance(raw, dict):
        return [], [f"{manifest_path}: publish-manifest.json must be an object"]
    entities: list[dict] = []
    prs = raw.get("prs")
    if isinstance(prs, dict):
        for pr_number, entry in prs.items():
            if not isinstance(entry, dict):
                continue
            page = entry.get("export_file")
            if not page:
                continue
            entities.append(
                {
                    "id": page,
                    "pull_request": int(pr_number) if str(pr_number).isdigit() else pr_number,
                    "artifact_url": entry.get("artifact_url"),
                    "published_at": entry.get("published_at"),
                }
            )
    index_entry = raw.get("index")
    if isinstance(index_entry, dict) and index_entry.get("artifact_url"):
        entities.append(
            {
                "id": "exports/index.html",
                "pull_request": None,
                "artifact_url": index_entry.get("artifact_url"),
                "published_at": index_entry.get("published_at"),
            }
        )
    return entities, []


# --------------------------------------------------------------------------
# joins — resolves adr_to_pull_request, epic_to_pull_request, slice_to_epic,
# context_verifies_district, district_uncovered, adr_to_context, and
# adr_to_district. See ADR-0018 and 03-program-design.md.
# --------------------------------------------------------------------------

def gh_pr_for_branch(branch: str, warnings: list[str], gh_state: dict) -> int | None:
    """Look up the pull request whose head branch equals ``branch``.

    Uses ``gh pr list --head <branch> --state all``. Caches results and
    caches an unavailable ``gh`` across calls, so one offline machine does
    not retry the network once per branch. Returns None when no pull
    request exists yet, or when ``gh`` cannot answer.
    """
    if gh_state.get("unavailable"):
        return None
    cache = gh_state.setdefault("cache", {})
    if branch in cache:
        return cache[branch]
    try:
        out = subprocess.check_output(
            ["gh", "pr", "list", "--head", branch, "--state", "all", "--json", "number,state"],
            text=True,
            stderr=subprocess.PIPE,
            timeout=30,
        )
    except FileNotFoundError:
        gh_state["unavailable"] = True
        warnings.append("gh is not on PATH. Every branch-to-pull-request lookup is unresolved.")
        return None
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        gh_state["unavailable"] = True
        warnings.append(
            f"gh pr list failed ({exc}). Treating gh as unavailable for the rest of this build. "
            "Every remaining branch-to-pull-request lookup is unresolved."
        )
        return None
    try:
        rows = json.loads(out)
    except json.JSONDecodeError:
        cache[branch] = None
        return None
    number = rows[0]["number"] if rows else None
    cache[branch] = number
    return number


def resolve_epic_pull_requests(
    epic_entities: list[dict], warnings: list[str]
) -> tuple[dict[str, int], dict[str, str]]:
    """Resolve every epic's branch to a pull request, and record its status.

    An epic with no branch has not started. That is correct, not missing,
    so it never reaches ``gh``. Status is one of ``unstarted`` (no branch),
    ``no-pull-request`` (branch exists, gh found none), ``unknown`` (gh
    could not answer), or the pull request's own open, merged, or closed
    state.
    """
    gh_state: dict = {}
    epic_to_pr: dict[str, int] = {}
    epic_status: dict[str, str] = {}
    for epic in epic_entities:
        branch = epic.get("branch")
        if not branch:
            epic_status[epic["id"]] = "unstarted"
            continue
        if gh_state.get("unavailable"):
            epic_status[epic["id"]] = "unknown"
            continue
        number = gh_pr_for_branch(branch, warnings, gh_state)
        if number is None and isinstance(epic.get("pr"), int):
            # gh found no pull request or could not answer. The epic's own authored
            # `pr` still names one, so the join keeps it. Without this fallback a
            # build that ran with gh unavailable drops the pull request from every
            # design page, with no warning beyond the gh one.
            number = epic["pr"]
        if number is None:
            epic_status[epic["id"]] = "unknown" if gh_state.get("unavailable") else "no-pull-request"
            continue
        epic_to_pr[epic["id"]] = number
        epic_status[epic["id"]] = "open"  # refined against pull_request entities by the caller
    return epic_to_pr, epic_status


def refine_epic_status(epic_status: dict[str, str], epic_to_pr: dict[str, int], pull_requests: list[dict]) -> None:
    """Replace the placeholder 'open' status with the real pull request state."""
    state_by_number = {pr["id"]: pr.get("state") for pr in pull_requests}
    for epic_id, pr_number in epic_to_pr.items():
        state = state_by_number.get(pr_number)
        if state:
            epic_status[epic_id] = str(state).lower()


# The word of an epic: a closed lifecycle or an implemented design reads completed, a superseded design
# reads superseded, and an in_progress lifecycle reads in_progress. An open epic keeps the pull request word.
def apply_epic_lifecycle(epic_status: dict[str, str], epics: list[dict], stages: dict[str, str]) -> None:
    """Set each epic's status word from its tracker lifecycle and its design stage."""
    for epic in epics:
        lifecycle = epic.get("state")
        stage = stages.get(str(epic["id"]).split("/", 1)[0])
        if lifecycle == "closed" or stage == "implemented":
            epic_status[epic["id"]] = "completed"
        elif stage == "superseded":
            epic_status[epic["id"]] = "superseded"
        elif lifecycle == "in_progress":
            epic_status[epic["id"]] = "in_progress"


def apply_portfolio_epic_states(epic_status: dict[str, str], portfolios: list[dict]) -> None:
    """Set the epic state of each epic that a valid portfolio counts. An epic outside every portfolio keeps its word.

    The epic that a `counts_as` member delivers takes the word of the first epic of that member,
    when the index holds a page for the delivered epic.
    """
    for portfolio in portfolios:
        words = {}
        for epic in portfolio.get("epics", []):
            epic_status[epic["id"]] = epic["state"]
            words.setdefault(epic["member"], epic["state"])
        for member in portfolio.get("members", []):
            if member.get("counts_as") in epic_status and member["program"] in words and not member.get("left"):
                epic_status[member["counts_as"]] = words[member["program"]]


def _slice_order(record) -> tuple[str, int]:
    number = record.envelope.get("n")
    if number is None:
        tail = re.search(r"(\d+)$", record.id)
        number = int(tail.group(1)) if tail else 0
    epic = reader.epic_key(str(record.envelope.get("feature") or ""), record.parent or "")
    return epic, int(number)


def _ready_by_design(snapshot: reader.TrackerSnapshot | None) -> dict[str, list]:
    """The ready slice records of each design, ordered by epic id, then slice number."""
    by_design: dict[str, list] = {}
    for record in (snapshot.ready if snapshot is not None else None) or []:
        epic, _ = _slice_order(record)
        by_design.setdefault(epic.split("/", 1)[0], []).append(record)
    return {design: sorted(rows, key=_slice_order) for design, rows in by_design.items()}


def _tracker_pull_requests(snapshot: reader.TrackerSnapshot | None, design_id: str) -> list[dict]:
    rows: list[dict] = []
    for record in (snapshot.pull_requests.values() if snapshot is not None else []):
        epics = [epic for epic in record.tracks if epic.split("/", 1)[0] == design_id]
        if not epics:
            continue
        match = re.fullmatch(r"gh-(\d+)", record.external_ref or "")
        rows.append(
            {
                "ref": record.id,
                "number": int(match.group(1)) if match else None,
                "state": "merged" if record.lifecycle == "closed" else "open",
                "epics": epics,
            }
        )
    return rows


def resolve_design_tracker(
    designs: list[dict], snapshot: reader.TrackerSnapshot | None, warnings: list[str]
) -> dict[str, dict]:
    """One entry for each design: its stage source, its next ready slice, and its tracked pull requests."""
    readable = snapshot is not None and snapshot.error is None
    ready = _ready_by_design(snapshot) if readable else {}
    result: dict[str, dict] = {}
    for design in designs:
        design_id = design["id"]
        rows = ready.get(design_id, [])
        next_ready = rows[0].id if rows else None
        if rows and design.get("stage") in ("implemented", "superseded"):
            warnings.append(
                f"the tracker lists slice {rows[0].id} as ready, but design {design_id} is {design['stage']}"
            )
            next_ready = None
        result[design_id] = {
            "stage_source": "unread" if design.get("stage_source") == "unread" else (
                design.get("stage_source") if readable else "goal"
            ),
            "next_ready": next_ready,
            "pull_requests": _tracker_pull_requests(snapshot, design_id) if readable else [],
        }
    return result


def tracker_join(snapshot: reader.TrackerSnapshot | None, repo: Path) -> dict:
    adapter = reader.open_adapter(repo) if snapshot is not None else None
    return {
        "adapter": adapter.name if adapter is not None else None,
        "read": snapshot is not None and snapshot.error is None and adapter is not None,
    }


def adrs_reaching_design(adr_id: str, adr_record: dict, design_records: dict[str, dict]) -> list[str]:
    """Return the design ids an ADR reaches: named in goal.adrs, goal.adr, or
    an epic's ``adr``, or via a ``related`` path into that design's own directory."""
    reached: list[str] = []
    related = adr_record.get("related") or []
    for design_id, record in design_records.items():
        goal = record.get("goal") or {}
        adrs_named = list(goal.get("adrs") or ([goal["adr"]] if goal.get("adr") else []))
        adrs_named += [e["adr"] for e in goal.get("epics") or [] if isinstance(e, dict) and e.get("adr")]
        if adr_id in adrs_named:
            reached.append(design_id)
            continue
        prefix = f"docs/architecture/designs/{design_id}/"
        if any(isinstance(r, str) and prefix in r for r in related):
            reached.append(design_id)
    return reached


def resolve_adr_to_pull_request(
    adrs_viewer: dict[str, dict],
    design_records: dict[str, dict],
    epic_entities: list[dict],
    epic_to_pr: dict[str, int],
) -> dict[str, dict]:
    """Resolve every ADR to its pull request, direct path first.

    ``via`` names which path resolved: ``direct`` (frontmatter carries
    ``source_pr``), ``epic`` (through a design and an epic's branch), or
    ``none`` (neither path resolves). ``path`` names the epics travelled,
    so a reader can see why the join landed where it did.
    """
    epics_by_design: dict[str, list[dict]] = {}
    for epic in epic_entities:
        epics_by_design.setdefault(epic["design"], []).append(epic)

    result: dict[str, dict] = {}
    for adr_id, record in sorted(adrs_viewer.items()):
        source_pr = record.get("source_pr")
        if source_pr:
            result[adr_id] = {"pr": source_pr, "via": "direct", "path": []}
            continue

        design_ids = adrs_reaching_design(adr_id, record, design_records)
        candidate_epics = [
            epic["id"] for design_id in design_ids for epic in epics_by_design.get(design_id, [])
        ]
        if not candidate_epics:
            result[adr_id] = {"pr": None, "via": "none", "path": []}
            continue

        resolved_pr = None
        for epic_id in candidate_epics:
            if epic_id in epic_to_pr:
                resolved_pr = epic_to_pr[epic_id]
                break
        result[adr_id] = {"pr": resolved_pr, "via": "epic", "path": candidate_epics}
    return result


def resolve_slice_to_epic(
    repo: Path, epic_entities: list[dict]
) -> tuple[dict[str, str], dict[str, str], list[str]]:
    """Read every ``04-slices.md`` and join each slice to the epic it
    advances. ``04-slices.md`` groups slices epic-first: a header row
    (an empty slice number) names the epic, and every slice row below it,
    up to the next header, belongs to that epic.

    An epic header must carry the scoped id, ``<design>/<epic-id>``. A bare
    id such as ``E1`` does not identify one epic, because more than one
    design can declare the same bare id. The join never guesses between
    them. A bare id, or a scoped id that names no real epic, produces an
    unresolved slice with a stated reason instead of a guessed epic.

    Returns ``(slice_to_epic, slice_to_epic_unresolved, warnings)``. The
    first dict holds only slices that resolved. The second names, for
    every slice that did not, why the join failed.
    """
    warnings: list[str] = []
    result: dict[str, str] = {}
    unresolved: dict[str, str] = {}
    epic_ids = {epic["id"] for epic in epic_entities}
    plans_dir = repo / PLANS_SOURCE_SUBDIR
    if not plans_dir.is_dir():
        return result, unresolved, warnings
    for slices_path in sorted(plans_dir.glob("*/04-slices.md")):
        feature = slices_path.parent.name
        current_epic: str | None = None
        current_reason: str | None = None
        for line in slices_path.read_text().splitlines():
            stripped = line.strip()
            header_id = slice_table.parse_header_epic_id(stripped)
            if header_id:
                if "/" not in header_id:
                    current_epic = None
                    current_reason = (
                        f"epic header {header_id!r} is a bare id, not a scoped "
                        "<design>/<epic-id> id, and more than one design can "
                        "share a bare id."
                    )
                    warnings.append(f"{slices_path}: {current_reason}")
                elif header_id not in epic_ids:
                    current_epic = None
                    current_reason = f"epic header names {header_id!r}, which no design declares."
                    warnings.append(f"{slices_path}: {current_reason}")
                else:
                    current_epic = header_id
                    current_reason = None
                continue
            row = slice_table.parse_row(stripped)
            if row is None:
                continue
            number = row.n
            slice_id = f"{feature}/{number}"
            if current_epic:
                result[slice_id] = current_epic
            elif current_reason:
                unresolved[slice_id] = current_reason
            else:
                reason = "slice declares no epic header above it."
                unresolved[slice_id] = reason
                warnings.append(f"{slices_path}: slice {number} {reason}")
    return result, unresolved, warnings


def resolve_context_district_joins(
    context_entities: list[dict], district_entities: list[dict], adr_to_district: dict[str, str]
) -> tuple[dict[str, list[str]], list[str]]:
    """Resolve ``context_verifies_district`` and rank the uncovered districts.

    A district is uncovered when no context's ``verifies`` list names it.
    ``district_uncovered`` ranks those districts by how many ADRs anchor to
    them, most-pointed-at first, per ADR-0018's describe-backlog rule.
    """
    context_verifies_district: dict[str, list[str]] = {}
    verified: set[str] = set()
    for context in context_entities:
        districts = context.get("verifies") or []
        if districts:
            context_verifies_district[context["id"]] = list(districts)
            verified.update(districts)

    district_ids = [d["id"] for d in district_entities]
    counts: dict[str, int] = {}
    for district_id in adr_to_district.values():
        counts[district_id] = counts.get(district_id, 0) + 1

    uncovered = [d for d in district_ids if d not in verified]
    uncovered.sort(key=lambda d: (-counts.get(d, 0), d))
    return context_verifies_district, uncovered


def resolve_adr_context_district(adrs_viewer: dict[str, dict]) -> tuple[dict[str, str], dict[str, str]]:
    """Read each ADR's ``maps_to`` block for a direct context or district anchor."""
    adr_to_context: dict[str, str] = {}
    adr_to_district: dict[str, str] = {}
    for adr_id, record in adrs_viewer.items():
        maps_to = record.get("maps_to") or {}
        if not isinstance(maps_to, dict):
            continue
        context = maps_to.get("context")
        if context:
            adr_to_context[adr_id] = context
        district = maps_to.get("district")
        if district:
            adr_to_district[adr_id] = district
    return adr_to_context, adr_to_district


def resolve_feature_gates(repo: Path) -> dict[str, list[dict]]:
    plans_dir = repo / PLANS_SOURCE_SUBDIR
    gates_by_feature: dict[str, list[dict]] = {}
    if not plans_dir.is_dir():
        return gates_by_feature
    plan_doc_features = {
        (doc["kind"], doc["feature_slug"])
        for doc in discover_plan_gate_docs(repo)
        if doc["kind"] in PLAN_DOC_GATES
    }
    interaction_design_features = {
        path.parent.name for path in plans_dir.glob("*/interaction-design.md") if path.is_file()
    }
    for status_path in sorted(plans_dir.glob("*/00-status.md")):
        feature = status_path.parent.name
        gates = []
        try:
            text = status_path.read_text()
        except OSError:
            continue
        # gate_status is the one parser of a gate block: the gate line carries
        # the approval state, and the link lives on its own `view:` line under
        # it (ADR-0032, amendment of 2026-09-28). The portable route projects
        # into its own field, and the machine-specific absolute URL never
        # reaches the index. A block with no view line projects no `view` key.
        for step in gate_status.parse_status_gates(text):
            gate = {
                "n": step["n"],
                "name": step["name"],
                "state": step["state"],
            }
            if step["view"] is not None:
                gate["view"] = step["view"]
            doc_kind = GATE_DOC_KINDS.get(gate["n"])
            if doc_kind and (doc_kind, feature) in plan_doc_features:
                gate["doc"] = feature
                gate["doc_kind"] = doc_kind
            elif gate["n"] == "2b" and feature in interaction_design_features:
                gate["doc"] = feature
                gate["doc_kind"] = "interaction"
            gates.append(gate)
        if gates:
            gates_by_feature[feature] = gates
    return gates_by_feature


def resolve_joins(
    repo: Path,
    adrs_viewer: dict[str, dict],
    designs_viewer: dict[str, dict],
    entities: dict[str, list[dict]],
    snapshot: reader.TrackerSnapshot | None = None,
) -> tuple[dict, list[str]]:
    """Resolve every join this slice adds. Returns (joins, warnings).

    A warning is a degraded-but-visible condition, such as ``gh`` being
    unavailable. It never aborts the build, unlike a ``failures`` entry.
    With no snapshot the callers that predate the snapshot read the
    tracker themselves.
    """
    warnings: list[str] = []

    epic_to_pr, epic_status = resolve_epic_pull_requests(entities["epic"], warnings)
    refine_epic_status(epic_status, epic_to_pr, entities["pull_request"])
    stages = {design["id"]: design.get("stage") for design in entities.get("design", [])}
    apply_epic_lifecycle(epic_status, entities["epic"], stages)
    apply_portfolio_epic_states(epic_status, entities.get("portfolio", []))

    adr_to_context, adr_to_district = resolve_adr_context_district(adrs_viewer)

    adr_to_pull_request = resolve_adr_to_pull_request(
        adrs_viewer, designs_viewer, entities["epic"], epic_to_pr
    )

    slice_to_epic, slice_to_epic_unresolved, slice_warnings = resolve_slice_to_epic(
        repo, entities["epic"]
    )
    warnings.extend(slice_warnings)

    context_verifies_district, district_uncovered = resolve_context_district_joins(
        entities["context"], entities["district"], adr_to_district
    )

    feature_gates = resolve_feature_gates(repo)

    joins = {
        "adr_to_pull_request": adr_to_pull_request,
        "epic_to_pull_request": epic_to_pr,
        "epic_status": epic_status,
        "slice_to_epic": slice_to_epic,
        "slice_to_epic_unresolved": slice_to_epic_unresolved,
        "context_verifies_district": context_verifies_district,
        "district_uncovered": district_uncovered,
        "adr_to_context": adr_to_context,
        "adr_to_district": adr_to_district,
        "feature_gates": feature_gates,
        "tracker": tracker_join(snapshot, repo),
        "design_tracker": resolve_design_tracker(entities.get("design", []), snapshot, warnings),
    }
    return joins, warnings


# --------------------------------------------------------------------------
# freshness — a sources block holds a content hash per docs/ subtree plus
# the git head. is_stale() recomputes it and compares.
# --------------------------------------------------------------------------

TRACKED_SUBTREES = (
    "docs/architecture/adr",
    "docs/architecture/designs",
    "docs/architecture/contexts",
    "docs/plans",
    ".cobuilder/rubrics",
)


def hash_tree(path: Path) -> str:
    """A stable content hash of every file under ``path``, sorted by
    relative path. Returns a sentinel when the directory does not exist,
    so a missing tree still fingerprints as one deterministic value."""
    import hashlib

    if not path.is_dir():
        return "sha256:absent"
    digest = hashlib.sha256()
    for file_path in sorted(p for p in path.rglob("*") if p.is_file()):
        digest.update(str(file_path.relative_to(path)).encode("utf-8"))
        digest.update(b"\0")
        digest.update(file_path.read_bytes())
        digest.update(b"\0")
    return f"sha256:{digest.hexdigest()}"


def git_head(repo: Path) -> str | None:
    try:
        return subprocess.check_output(
            ["git", "-C", str(repo), "rev-parse", "HEAD"], text=True, stderr=subprocess.PIPE
        ).strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None


def compute_sources(repo: Path) -> dict:
    """Content hash per tracked docs/ subtree, plus the git head."""
    return {
        "git_head": git_head(repo),
        "trees": {subtree: hash_tree(repo / subtree) for subtree in TRACKED_SUBTREES},
    }


def is_stale(index: dict, repo: Path) -> bool:
    """True when any tracked subtree hash or the git head has moved."""
    recorded = index.get("sources")
    if not recorded:
        return True
    return compute_sources(repo) != recorded


def build_time() -> str:
    """The index build time, ISO 8601 in UTC. It sits outside `sources`."""
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# --------------------------------------------------------------------------
# assembly
# --------------------------------------------------------------------------


def record_gap_warnings(design_id: str, narrative: dict | None) -> list[str]:
    """Name each part of the record that a design lacks. The viewer states none."""
    known = {"problem", "constraint", "decision", "risk"}
    problem_solution = (narrative or {}).get("problem_solution")
    beats = problem_solution.get("beats") if isinstance(problem_solution, dict) else None
    kinds = [beat.get("kind") for beat in beats or [] if isinstance(beat, dict)]
    warnings: list[str] = []
    if not {"problem", "constraint"} & set(kinds):
        warnings.append(f"{design_id}: no beat of kind problem or constraint is recorded")
    if not {"decision", "risk"} & set(kinds):
        warnings.append(f"{design_id}: no beat of kind decision or risk is recorded")
    unknown = sorted({str(kind) for kind in kinds if kind not in known})
    if unknown:
        warnings.append(f"{design_id}: beats carry a kind outside the four the split names: {', '.join(unknown)}")
    return warnings


def build_index(repo: Path, bundle_dir: Path) -> tuple[dict, dict, dict, list[str]]:
    """Full rebuild. Reads docs/ plus the bundle. Never merges, never authors.

    Returns (index, adrs_viewer_records, designs_viewer_records, failures).
    """
    failures: list[str] = []

    # One read of the whole tracker feeds the designs, the slices, and the joins.
    tracker_snapshot = reader.snapshot(repo)

    adr_entities, adrs_viewer, adr_failures = collect_adrs(repo)
    failures.extend(adr_failures)

    design_warnings: list[str] = []
    design_entities, epic_entities, designs_viewer, design_failures = collect_designs(
        repo, tracker_snapshot, design_warnings
    )
    failures.extend(design_failures)
    for design_warning in design_warnings:
        print(f"warning: {design_warning}", file=sys.stderr)

    context_entities, boundary_rule_entities, context_failures = collect_contexts(repo)
    failures.extend(context_failures)

    district_entities, district_failures = collect_districts(bundle_dir)
    failures.extend(district_failures)

    slice_entities, plan_failures = collect_slices(repo, tracker_snapshot)
    failures.extend(plan_failures)

    pull_request_entities, pr_failures = collect_pull_requests(bundle_dir)
    failures.extend(pr_failures)

    publication_entities, publication_failures = collect_publications(bundle_dir)
    failures.extend(publication_failures)

    program_design_entities, epic_design_entities, gate_doc_failures = collect_gate_docs(repo)
    failures.extend(gate_doc_failures)

    interaction_design_entities = discover_interaction_design_docs(repo)

    portfolio_entities, portfolio_warnings = portfolio_fold.collect_portfolios(repo, tracker_snapshot)
    for portfolio_warning in portfolio_warnings:
        print(f"warning: {portfolio_warning}", file=sys.stderr)

    entities = {
        "adr": adr_entities,
        "design": design_entities,
        "epic": epic_entities,
        "context": context_entities,
        "district": district_entities,
        "boundary_rule": boundary_rule_entities,
        "pull_request": pull_request_entities,
        "slice": slice_entities,
        "publication": publication_entities,
        **collect_plan_docs(repo),
        "program_design": program_design_entities,
        "epic_design": epic_design_entities,
        "interaction_design": interaction_design_entities,
        "rubric": seal_open_rubrics(collect_rubrics(repo), slice_entities),
        "slice_hours": slice_hours.collect(repo),
        **({"portfolio": portfolio_entities} if portfolio_entities else {}),
    }

    joins, join_warnings = resolve_joins(repo, adrs_viewer, designs_viewer, entities, tracker_snapshot)
    for warning in join_warnings:
        print(f"warning: {warning}", file=sys.stderr)
    for name, record in sorted(designs_viewer.items()):
        soft, hard = prose_budget.split_overages(
            prose_budget.design_overages(record, f"docs/architecture/designs/{name}/")
        )
        for over in soft:
            print(f"warning: over the prose budget: {over}", file=sys.stderr)
        for over in hard:
            print(f"warning: over the prose ceiling: {over}", file=sys.stderr)

    for design_id, record in designs_viewer.items():
        for warning in record_gap_warnings(design_id, record.get("narrative")):
            print(f"warning: {warning}", file=sys.stderr)

    # This step needs the slice_to_epic join, so it runs after resolve_joins().
    link_epic_design_docs(
        entities["epic"], entities["slice"], joins["slice_to_epic"], entities["epic_design"]
    )

    index = {
        "schema_version": INDEX_SCHEMA_VERSION,
        "built_at": build_time(),
        "sources": compute_sources(repo),
        "entities": entities,
        "joins": joins,
    }
    return index, adrs_viewer, designs_viewer, failures


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--repo", default=None, help="path to the git repo (default: cwd)")
    parser.add_argument(
        "--bundle-dir",
        default=None,
        help="must be <repo>/.cobuilder-architect/self if given; any other path is refused",
    )
    args = parser.parse_args()

    repo = resolve_repo(args.repo)
    self_dir = (repo / SELF_BUNDLE).resolve()
    if args.bundle_dir:
        given = Path(args.bundle_dir).resolve()
        if given != self_dir:
            print(
                "error: build_index.py is self-only.\n"
                f"  repo:        {repo}\n"
                f"  destination: {self_dir / 'data'}\n"
                f"  --bundle-dir was {given}, which is not the self bundle.\n"
                "remediation: omit --bundle-dir, or pass the self path. "
                "Never point this script at a foreign fixture.",
                file=sys.stderr,
            )
            sys.exit(1)

    require_compatible(self_dir, read_plugin_name())

    index, adrs_viewer, designs_viewer, failures = build_index(repo, self_dir)

    if failures:
        print("error: index build failed for one or more files:", file=sys.stderr)
        for failure in failures:
            print(f"  {failure}", file=sys.stderr)
        print(
            "remediation: fix the files listed above, then re-run. Nothing was written.",
            file=sys.stderr,
        )
        sys.exit(1)

    dest_dir = self_dir / "data"
    dest_dir.mkdir(parents=True, exist_ok=True)

    index_json_path = dest_dir / "index.json"
    index_js_path = dest_dir / "index.js"
    index_json_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    index_js_path.write_text(f"window.INDEX = {json.dumps(index, ensure_ascii=False)};\n")

    # Legacy projections. build_index.py subsumes build_adrs.py and
    # build_designs.py rather than sitting beside them (ADR-0018), so it
    # keeps writing the globals the viewer's existing modes already read.
    adrs_sorted = {rid: adrs_viewer[rid] for rid in sorted(adrs_viewer)}
    adrs_json_path = dest_dir / "adrs.json"
    adrs_js_path = dest_dir / "adrs.js"
    adrs_json_path.write_text(json.dumps(adrs_sorted, ensure_ascii=False, indent=2) + "\n")
    adrs_js_path.write_text(f"window.ADRS = {json.dumps(adrs_sorted, ensure_ascii=False)};\n")

    designs_sorted = {name: designs_viewer[name] for name in sorted(designs_viewer)}
    designs_js_path = dest_dir / "designs.js"
    designs_js_path.write_text(f"window.DESIGNS = {json.dumps(designs_sorted, ensure_ascii=False)};\n")

    stamp_generator(self_dir, read_plugin_name(), read_plugin_version())

    counts = {k: len(v) for k, v in index["entities"].items()}
    print(
        f"Wrote {index_json_path}, {index_js_path}, {adrs_json_path}, "
        f"{adrs_js_path}, and {designs_js_path} (full rebuild, not a merge). "
        f"Entity counts: {counts}"
    )


if __name__ == "__main__":
    main()
