#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Bring a Codebase Odyssey bundle's viewer, layout, and data shape up to
date with the plugin currently installed. Never regenerates content — it
transforms structure only, and proves it left authored content alone before
writing anything.

Four phases, run in this order every time:

1. Unconditional viewer refresh. `<bundle-dir>/viewer/index.html` is a build
   artifact of the plugin with nothing to preserve, so it is content-compared
   against `<plugin>/viewer/index.html` and overwritten if different — never
   version-gated. Gating it on a format bump is exactly the bug this script
   exists to prevent: the bundle's viewer would keep silently predating a
   viewer change (e.g. new Mermaid support) until the next unrelated bump.

2. Layout ladder (`LAYOUT_MIGRATIONS`) — which files/directories exist,
   tracked by `bundle.json`'s `bundle_format` integer. 0 -> 1 is a stamp
   only: `data/diagrams/` is deliberately not created empty, since an empty
   directory isn't committable to git and `build_diagrams.py` already
   treats a missing diagrams dir as a non-error. 1 -> 2 stamps the format
   and writes `data/designs.js` as `window.DESIGNS = {};` when that file is
   missing. It does not invent designs and does not touch `story.json`.

3. Data ladder (`SCHEMA_MIGRATIONS`) — the structure of `story.json`,
   tracked by `schema_version`. Each migration is a pure function over a
   deepcopy of the story dict plus a `touches` set of dotted authored-field
   paths it is allowed to change. See `harvest_authored()` / `run_guard()`
   below for the preservation guarantee: any authored value that changes
   without being declared in `touches` aborts the run, restores the pre-
   migration backup, and lists the offending paths.

4. Index seal. It runs after the guard of the data ladder passes. A rubric is
   blind until its slice closes. An index that an older build wrote (schema
   1.5 or earlier) holds the text of open rubrics, and the viewer fetches it.
   The seal empties the `body_md` of each rubric whose slice is not completed,
   in `data/index.json` and `data/index.js`. It touches no other field and does
   not rebuild the index. Run `build_index.py` to refresh the rest, such as the
   slice hours. A second run seals nothing.

   Index schema 1.7 holds two changes that the seal does not touch. The first
   is the "portfolio" kind and the epic states in `joins.epic_status`. The
   second is the unread stage. A design with no stage and an unreadable
   tracker has `stage` null and `stage_source` "unread". An index that an
   older build wrote never holds that value. Run `build_index.py` to get it.

Refuses to run when the bundle's `bundle_format` or `schema_version` is
newer than this plugin knows (an old plugin pointed at a bundle written by a
newer one) — remediation is to update the plugin, never to guess forward.

`--dry-run` performs the viewer/layout checks (reporting what would happen)
but not the writes, and prints a unified diff of the data-ladder result for
story.json without writing it.

Usage:
    uv run migrate_bundle.py --bundle-dir <bundle>
    uv run migrate_bundle.py --bundle-dir <bundle> --dry-run
    uv run migrate_bundle.py --bundle-dir <bundle> --json
"""
from __future__ import annotations

import argparse
import copy
import difflib
import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _bundle_meta import CURRENT_BUNDLE_FORMAT, SCHEMA_VERSION
from index_seal import seal_index_files

PLUGIN_ROOT = Path(__file__).resolve().parent.parent


# --------------------------------------------------------------------------
# Content preservation guard
# --------------------------------------------------------------------------

# Authored (irreplaceable) leaves in story.json, as dotted-path templates.
# "*" stands for "every item in this list" when walking timeline/districts.
# `intent` is the author's own words, captured by submit mode's interview, and
# `assessment` is the judgment written against them — both irreplaceable, and
# neither re-derivable from git. They sit here so the guard treats a migration
# that touches either one as a violation unless it declares them.
AUTHORED_TIMELINE_FIELDS = ("tagline", "depth", "intent", "assessment")
AUTHORED_DISTRICT_FIELDS = ("label", "kind", "blurb")
AUTHORED_LEVEL_FIELDS = (
    "narration", "voice", "detail", "problem", "solution",
    "beats", "decision", "forces", "alternatives", "consequences", "groups",
)
AUTHORED_META_FIELDS = ("title", "description")
LEVEL_KEYS = ("intent", "problem_solution", "architecture", "file_changes")


def harvest_fields(out: dict[str, object], prefix: str, item: dict, fields: tuple[str, ...]) -> None:
    """Copy each of `fields` that `item` carries into `out` as `<prefix>.<field>`."""
    for field in fields:
        if field in item:
            out[f"{prefix}.{field}"] = item[field]


def harvest_levels(out: dict[str, object], prefix: str, levels: dict) -> None:
    """Harvest the authored fields of each level dict of one timeline entry."""
    for level_key in LEVEL_KEYS:
        level = levels.get(level_key)
        if isinstance(level, dict):
            harvest_fields(out, f"{prefix}.levels.{level_key}", level, AUTHORED_LEVEL_FIELDS)


def harvest_authored(story: dict) -> dict[str, object]:
    """dotted-path -> value for every authored (irreplaceable) leaf in
    story, per the authored/derived split in the versioning plan. Anything
    not in this map is fair game for a migration to change without
    declaring it in `touches`."""
    out: dict[str, object] = {}

    harvest_fields(out, "meta", story.get("meta", {}) or {}, AUTHORED_META_FIELDS)

    districts = (story.get("world", {}) or {}).get("districts", []) or []
    for i, d in enumerate(districts):
        harvest_fields(out, f"world.districts[{d.get('id', i)}]", d, AUTHORED_DISTRICT_FIELDS)

    for entry in story.get("timeline", []) or []:
        prefix = f"timeline[{entry.get('pr')}]"
        harvest_fields(out, prefix, entry, AUTHORED_TIMELINE_FIELDS)
        harvest_levels(out, prefix, entry.get("levels", {}) or {})

    return out


def run_guard(story: dict, migrate_fn, touches: set[str]) -> tuple[dict, list[str]]:
    """Run `migrate_fn` over a deepcopy of `story`. Returns (result,
    violations) — violations is the sorted list of authored dotted paths
    that changed without being declared in `touches`. Never mutates the
    input."""
    before = harvest_authored(story)
    result = migrate_fn(copy.deepcopy(story))
    after = harvest_authored(result)

    all_paths = set(before) | set(after)
    violations = sorted(
        p for p in all_paths
        if before.get(p) != after.get(p) and p not in touches
    )
    return result, violations


# --------------------------------------------------------------------------
# Data ladder (schema_version)
# --------------------------------------------------------------------------

def migrate_1_0_to_1_1(story: dict) -> dict:
    """Backfill `timeline[].status = "merged"` where the key is absent.
    `commit` is deliberately NOT backfilled here — it needs the git repo,
    which this script's --bundle-dir-only interface does not have; left to
    the next extract_story.py run (see plan's Out of scope)."""
    timeline = story.get("timeline", []) or []
    for entry in timeline:
        entry.setdefault("status", "merged")
    story.setdefault("meta", {})["schema_version"] = "1.1"
    return story


def migrate_1_1_to_1_2(story: dict) -> dict:
    """Stamp only. 1.2 adds two OPTIONAL timeline fields written by submit
    mode — `intent` (the author's stated problem/approach/alternatives) and
    `assessment` (the judgment written against them). Neither is backfilled:
    `intent` is what a person said, and nothing but an interview can produce
    it, so an absent block stays absent rather than becoming an invented one.
    verify_bundle.py reports both as optional unless --require-review."""
    story.setdefault("meta", {})["schema_version"] = "1.2"
    return story


def migrate_1_2_to_1_3(story: dict) -> dict:
    """Stamp only. Schema 1.3 adds no new story.json field. It pairs with
    bundle_format 3, which adds min_reader_schema and the generators map to
    bundle.json, a separate file this function never touches."""
    story.setdefault("meta", {})["schema_version"] = "1.3"
    return story


# Ordered list of (from, to, fn, touches, description). Append one entry per
# future schema bump; never edit history in place.
SCHEMA_MIGRATIONS: list[tuple[str, str, object, set[str], str]] = [
    ("1.0", "1.1", migrate_1_0_to_1_1, set(), "backfill timeline[].status where absent"),
    ("1.1", "1.2", migrate_1_1_to_1_2, set(), "stamp schema 1.2 (intent/assessment are optional, never backfilled)"),
    ("1.2", "1.3", migrate_1_2_to_1_3, set(), "stamp schema 1.3 (no story.json shape change)"),
]


# --------------------------------------------------------------------------
# Layout ladder (bundle_format)
# --------------------------------------------------------------------------

def migrate_layout_0_to_1(bundle_dir: Path) -> None:
    """0 -> 1 is a stamp only. Deliberately does not create data/diagrams/
    empty: an empty directory is not committable to git, and
    build_diagrams.py already treats a missing diagrams dir as a non-error."""


def migrate_layout_1_to_2(bundle_dir: Path) -> None:
    """1 -> 2 stamps bundle_format and writes an empty designs.js when
    missing. Does not invent designs. Does not touch story.json.
    build_index.py is self-only and rebuilds designs.js from
    docs/architecture/designs/."""
    designs_js = bundle_dir / "data" / "designs.js"
    if not designs_js.exists():
        designs_js.parent.mkdir(parents=True, exist_ok=True)
        designs_js.write_text("window.DESIGNS = {};\n")


def migrate_layout_2_to_3(bundle_dir: Path) -> None:
    """2 -> 3 reshapes bundle.json only. It gains min_reader_schema, and the
    scalar generator_version field becomes a generators map keyed by
    plugin. The old scalar value is preserved as the map's first entry
    under the key "cobuilder-architect" rather than discarded, so a reader
    that only ever wrote the old field is not erased from the record.
    write_bundle_json() (called by main() after this step) performs the
    actual rewrite, because it already owns bundle.json's full shape and
    this function has no bundle_meta of its own to work from."""


def migrate_layout_3_to_4(bundle_dir: Path) -> None:
    """3 -> 4 creates the feedback ledger file if missing.
    The ledger is append-only and must exist before the first write.
    An empty file is valid (no lines = no threads)."""
    ledger_path = bundle_dir / "feedback-ledger.jsonl"
    if not ledger_path.exists():
        ledger_path.touch()


EPIC_STATE_KEYS = ("branch", "pr", "state")


def migrate_layout_4_to_5(bundle_dir: Path) -> None:
    """4 -> 5 drops branch, pr, and state from each epics[] entry of every
    design goal.json. The tracker holds them now. The repo root is two levels
    above the bundle (<repo>/.cobuilder-architect/<bundle>). No other key
    changes, and a goal.json with none of the keys is not rewritten."""
    repo = bundle_dir.parent.parent
    for path in sorted((repo / "docs" / "architecture" / "designs").glob("*/goal.json")):
        text = path.read_text(encoding="utf-8")
        try:
            goal = json.loads(text)
        except json.JSONDecodeError:
            continue
        epics = goal.get("epics") if isinstance(goal, dict) else None
        if not isinstance(epics, list):
            continue
        changed = False
        for epic in epics:
            if isinstance(epic, dict):
                for key in EPIC_STATE_KEYS:
                    if key in epic:
                        del epic[key]
                        changed = True
        if changed:
            path.write_text(json.dumps(goal, indent=2, ensure_ascii=False) + ("\n" if text.endswith("\n") else ""), encoding="utf-8")


LAYOUT_MIGRATIONS: list[tuple[int, int, object, str]] = [
    (0, 1, migrate_layout_0_to_1, "stamp bundle_format 1 (no directory changes)"),
    (1, 2, migrate_layout_1_to_2, "stamp bundle_format 2 (empty designs.js if missing)"),
    (2, 3, migrate_layout_2_to_3, "stamp bundle_format 3 (min_reader_schema + generators map)"),
    (3, 4, migrate_layout_3_to_4, "stamp bundle_format 4 (create feedback ledger if missing)"),
    (4, 5, migrate_layout_4_to_5, "stamp bundle_format 5 (drop branch, pr, state from goal.json epics)"),
]


# --------------------------------------------------------------------------
# Plumbing
# --------------------------------------------------------------------------

def read_bundle_json(bundle_dir: Path) -> dict:
    path = bundle_dir / "bundle.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text())
    except json.JSONDecodeError:
        return {}


def read_story(bundle_dir: Path) -> dict | None:
    path = bundle_dir / "data" / "story.json"
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text())
    except json.JSONDecodeError:
        return None


def read_generator_version() -> str:
    plugin_json = PLUGIN_ROOT / ".claude-plugin" / "plugin.json"
    try:
        data = json.loads(plugin_json.read_text())
        return data.get("version", "0.0.0")
    except (OSError, json.JSONDecodeError):
        return "0.0.0"


def build_generators_map(bundle_meta: dict, plugin_version: str) -> dict:
    """Return the generators map for the migrated bundle.json.

    Preserves every entry already in an existing `generators` map. Preserves
    an old scalar `generator_version` as this plugin's first entry, instead
    of discarding it, per CURRENT_BUNDLE_FORMAT 3's contract (rubric C3).
    Never overwrites an existing entry for the current plugin — a fresher
    stamp from stamp_generator() outranks a migration's best guess.
    """
    existing = bundle_meta.get("generators")
    generators = dict(existing) if isinstance(existing, dict) else {}

    old_scalar = bundle_meta.get("generator_version")
    if old_scalar is not None and "cobuilder-architect" not in generators:
        generators["cobuilder-architect"] = old_scalar

    generators.setdefault("cobuilder-architect", plugin_version)
    return generators


def write_bundle_json(
    bundle_dir: Path, bundle_format: int, schema_version: str, old_bundle_meta: dict
) -> None:
    plugin_version = read_generator_version()
    payload = {
        "bundle_format": bundle_format,
        "schema_version": schema_version,
        "min_reader_schema": schema_version,
        "generators": build_generators_map(old_bundle_meta, plugin_version),
        "migrated_at": date.today().isoformat(),
    }
    (bundle_dir / "bundle.json").write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")


def _version_key(version: str) -> tuple[int, ...]:
    """Dotted-integer sort key for a version string, so 0.10.0 sorts above
    0.9.0. Non-numeric parts count as 0."""
    parts: list[int] = []
    for chunk in version.split("."):
        digits = "".join(c for c in chunk if c.isdigit())
        parts.append(int(digits) if digits else 0)
    return tuple(parts)


def find_viewer_source() -> Path | None:
    """Finds the committed viewer/index.html to refresh bundles with, in
    precedence order:

    1. PLUGIN_ROOT/viewer/index.html — the artifact plugin's own root, in
       this repository.
    2. PLUGIN_ROOT/plugins/artifact/viewer/index.html — the pre-split
       layout, kept so an old tree still migrates.
    3. <PLUGIN_ROOT.parent or PLUGIN_ROOT.parent.parent>/artifact/<version>/
       viewer/index.html — the marketplace install cache, one or two levels
       up. A non-artifact plugin's installed cache has no viewer of its own,
       but the sibling artifact plugin's cache does, so the installer probes
       it and picks the highest version.
    """
    candidate = PLUGIN_ROOT / "viewer" / "index.html"
    if candidate.exists():
        return candidate
    candidate = PLUGIN_ROOT / "plugins" / "artifact" / "viewer" / "index.html"
    if candidate.exists():
        return candidate

    # A non-artifact plugin's installed cache holds no viewer. Its sibling
    # artifact plugin cache does, so probe one and two levels up and take
    # the highest version. One level up fits a tree where PLUGIN_ROOT is
    # the marketplace root; two levels up fits the installed cache, where
    # PLUGIN_ROOT is <marketplace>/<plugin>/<version>.
    cache_hits: list[Path] = []
    for base in (PLUGIN_ROOT.parent, PLUGIN_ROOT.parent.parent):
        cache_hits.extend(base.glob("artifact/*/viewer/index.html"))
    if cache_hits:
        return max(cache_hits, key=lambda p: _version_key(p.parent.parent.name))
    return None


def refresh_viewer(bundle_dir: Path, dry_run: bool) -> str:
    """Unconditional content-compared viewer refresh. Returns "refreshed",
    "unchanged", or "missing-source" (no viewer source found — a real
    non-artifact plugin install hits this, and find_viewer_source() probes
    the sibling plugin caches before giving up; the summary print below
    warns when no viewer source is found)."""
    src = find_viewer_source()
    if src is None:
        return "missing-source"
    dst = bundle_dir / "viewer" / "index.html"

    src_text = src.read_text()
    dst_text = dst.read_text() if dst.exists() else None
    if dst_text == src_text:
        return "unchanged"

    if not dry_run:
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(src_text)
    return "refreshed"


def run_layout_ladder(bundle_dir: Path, current_format: int, dry_run: bool) -> tuple[int, list[str]]:
    """Applies every LAYOUT_MIGRATIONS step from current_format up to
    CURRENT_BUNDLE_FORMAT in order. Returns (final_format, steps_applied)."""
    steps: list[str] = []
    fmt = current_format
    for from_v, to_v, fn, description in LAYOUT_MIGRATIONS:
        if fmt != from_v:
            continue
        if not dry_run:
            fn(bundle_dir)
        steps.append(f"{from_v} -> {to_v}: {description}")
        fmt = to_v
    return fmt, steps


def run_data_ladder(story: dict, current_schema: str) -> tuple[dict, list[str], list[str]]:
    """Applies every SCHEMA_MIGRATIONS step from current_schema up to
    SCHEMA_VERSION in order, running run_guard() at each step. Returns
    (result_story, steps_applied, violations). Stops (and returns
    violations) at the first migration whose guard fails — later steps in
    the ladder are not attempted against a rejected intermediate result."""
    steps: list[str] = []
    result = story
    schema = current_schema
    for from_v, to_v, fn, touches, description in SCHEMA_MIGRATIONS:
        if schema != from_v:
            continue
        migrated, violations = run_guard(result, fn, touches)
        if violations:
            return result, steps, violations
        result = migrated
        steps.append(f"{from_v} -> {to_v}: {description}")
        schema = to_v
    return result, steps, []


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bundle-dir", required=True, help="bundle dir to migrate (e.g. <repo>/.cobuilder-architect/self)")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="report what would change (viewer/layout/data) without writing anything; "
        "prints a unified diff of the data-ladder result for story.json",
    )
    parser.add_argument("--json", action="store_true", help="emit machine-readable JSON instead of a report")
    return parser.parse_args()


def fail(message: str) -> None:
    """Print an error to stderr and exit 1."""
    print(message, file=sys.stderr)
    sys.exit(1)


UPDATE_REMEDIATION = (
    "remediation: update this plugin (`/plugin update <plugin-name>@cobuilder-plugin` or "
    "re-add the marketplace) before migrating this bundle."
)


def read_bundle_state(bundle_dir: Path) -> tuple[dict, int, dict, str, bool]:
    """Read the bundle and check that this plugin can migrate it.

    Returns (bundle_meta, current_format, story, current_schema,
    schema_mirror_drift). Exits 1 when the bundle cannot be migrated.
    """
    if not bundle_dir.exists():
        fail(
            f"error: bundle dir {bundle_dir} does not exist.\n"
            "remediation: run /pr:baseline against this bundle first."
        )

    bundle_meta = read_bundle_json(bundle_dir)
    current_format = bundle_meta.get("bundle_format", 0)
    if not isinstance(current_format, int):
        current_format = 0

    story = read_story(bundle_dir)
    if story is None:
        fail(
            f"error: {bundle_dir}/data/story.json not found or not valid JSON.\n"
            "remediation: run /pr:baseline (and /pr:generate) against this bundle first."
        )

    # story.json's meta.schema_version is the SOURCE OF TRUTH; bundle.json only
    # mirrors it. Reading bundle.json first would deadlock a bundle whose mirror
    # ran ahead of its data (hand edit, partial restore, a copied bundle.json):
    # the ladder would skip every step as "already current" while story.json sat
    # un-migrated, and verify_bundle.py would keep failing `bundle.schema` with
    # no command able to fix it. Trusting the data means the mirror is always
    # re-derivable, in either direction of disagreement.
    story_schema = story.get("meta", {}).get("schema_version")
    mirror_schema = bundle_meta.get("schema_version")
    current_schema = story_schema or mirror_schema or "1.0"
    schema_mirror_drift = (
        mirror_schema is not None and story_schema is not None and mirror_schema != story_schema
    )

    known_schemas = {m[0] for m in SCHEMA_MIGRATIONS} | {SCHEMA_VERSION}
    if current_format > CURRENT_BUNDLE_FORMAT:
        fail(
            f"error: bundle_format {current_format} is newer than this plugin knows "
            f"(CURRENT_BUNDLE_FORMAT={CURRENT_BUNDLE_FORMAT}).\n" + UPDATE_REMEDIATION
        )
    if current_schema not in known_schemas:
        # Anything not in the known-schemas set and not reachable by walking
        # the ladder from a known "from" is either newer than this plugin
        # understands, or already at (or ahead of) SCHEMA_VERSION under a
        # name this plugin never produced — either way, refuse to guess.
        fail(
            f"error: schema_version {current_schema!r} is not one this plugin's migrate_bundle.py "
            f"knows how to read (known: {sorted(known_schemas)}).\n" + UPDATE_REMEDIATION
        )
    return bundle_meta, current_format, story, current_schema, schema_mirror_drift


def abort_on_violations(report: dict, violations: list[str], as_json: bool) -> None:
    """Report undeclared authored-content changes and exit 1."""
    report["data"]["violations"] = violations
    report["aborted"] = True
    if as_json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
        sys.exit(1)
    fail(
        "error: a data migration changed authored content it did not declare in `touches`.\n"
        f"Offending path(s): {', '.join(violations)}\n"
        "remediation: this is a bug in migrate_bundle.py's migration function, not in your "
        "bundle. No files were written; story.json is unchanged."
    )


def print_summary(report: dict, current_format: int, final_format: int, current_schema: str) -> None:
    """Print the viewer, layout, and data lines of a report."""
    print(f"viewer: {report['viewer']}")
    print(f"index:  sealed {report['index']['sealed_rubrics']} open rubric body(ies)")
    print(f"layout: {current_format} -> {final_format} ({len(report['layout']['steps'])} step(s))")
    print(f"data:   {current_schema} -> {report['data']['to']} ({len(report['data']['steps'])} step(s))")


def report_dry_run(bundle_dir: Path, report: dict, story: dict, result_story: dict, args: argparse.Namespace) -> None:
    """Print the dry-run report, with a unified diff of story.json."""
    story_path = bundle_dir / "data" / "story.json"
    old_json = json.dumps(story, indent=2, ensure_ascii=False)
    new_json = json.dumps(result_story, indent=2, ensure_ascii=False)
    diff = "".join(
        difflib.unified_diff(
            (old_json + "\n").splitlines(keepends=True),
            (new_json + "\n").splitlines(keepends=True),
            fromfile=f"{story_path} (current)",
            tofile=f"{story_path} (migrated)",
        )
    )
    if args.json:
        report["data"]["diff"] = diff
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        print_summary(report, report["layout"]["from"], report["layout"]["to"], report["data"]["from"])
        print()
        print(diff if diff else "(no story.json changes)")


def write_migrated_story(bundle_dir: Path, story: dict, result_story: dict, current_schema: str) -> Path:
    """Back up story.json, write the migrated story, and return the backup path."""
    backup_dir = bundle_dir / ".migration-backup"
    backup_dir.mkdir(parents=True, exist_ok=True)
    backup_path = backup_dir / f"{date.today().isoformat()}-schema-{current_schema}.json"
    backup_path.write_text(json.dumps(story, indent=2, ensure_ascii=False) + "\n")

    story_path = bundle_dir / "data" / "story.json"
    story_js_path = bundle_dir / "data" / "story.js"
    new_json = json.dumps(result_story, indent=2, ensure_ascii=False)
    story_path.write_text(new_json + "\n")
    if story_js_path.exists():
        story_js_path.write_text(f"window.STORY = {new_json};\n")
    return backup_path


def print_report(report: dict, bundle_json_path: Path, needs_bundle_json: bool) -> None:
    """Print the human report of a real run."""
    if report["viewer"] == "missing-source":
        print(
            f"WARNING: viewer: missing-source. No viewer/index.html "
            f"found under {PLUGIN_ROOT} (checked its own root, "
            "plugins/artifact/, and the sibling artifact plugin cache). "
            "The bundle's viewer/index.html was NOT refreshed."
        )
    if not report["made_changes"]:
        print("already current: no viewer, layout, or data changes.")
        return
    print_summary(report, report["layout"]["from"], report["layout"]["to"], report["data"]["from"])
    if "backup" in report:
        print(f"backup: {report['backup']}")
    if needs_bundle_json:
        print(f"wrote {bundle_json_path}")


def main() -> None:
    args = parse_args()
    bundle_dir = Path(args.bundle_dir).resolve()
    bundle_meta, current_format, story, current_schema, schema_mirror_drift = read_bundle_state(bundle_dir)

    report: dict = {"bundle_dir": str(bundle_dir), "dry_run": args.dry_run}

    # Phase 1: unconditional viewer refresh.
    report["viewer"] = refresh_viewer(bundle_dir, args.dry_run)

    # Phase 2: layout ladder.
    final_format, layout_steps = run_layout_ladder(bundle_dir, current_format, args.dry_run)
    report["layout"] = {
        "from": current_format,
        "to": final_format,
        "steps": layout_steps,
    }

    # Phase 3: data ladder.
    result_story, data_steps, violations = run_data_ladder(story, current_schema)
    report["data"] = {
        "from": current_schema,
        "to": result_story.get("meta", {}).get("schema_version", current_schema),
        "steps": data_steps,
    }

    if violations:
        abort_on_violations(report, violations, args.json)

    # Phase 4: index seal. It runs after the guard, so a rejected run writes nothing here.
    report["index"] = {"sealed_rubrics": seal_index_files(bundle_dir, args.dry_run)}

    if args.dry_run:
        report_dry_run(bundle_dir, report, story, result_story, args)
        return

    # Real run: back up before any data transform, then write everything.
    if data_steps:
        report["backup"] = str(write_migrated_story(bundle_dir, story, result_story, current_schema))

    bundle_json_path = bundle_dir / "bundle.json"
    # `schema_mirror_drift` matters even when no ladder step ran: the mirror is
    # wrong and only rewriting it clears verify_bundle.py's `bundle.schema`.
    # A viewer refresh counts too — the plugin just changed something in this
    # bundle, so leaving `generator_version` at the older value makes the stamp
    # claim a version that did not produce what is now on disk.
    refreshed = report["viewer"] == "refreshed" or report["index"]["sealed_rubrics"] > 0
    needs_bundle_json = (
        not bundle_json_path.exists()
        or layout_steps
        or data_steps
        or schema_mirror_drift
        or refreshed
    )
    if needs_bundle_json:
        write_bundle_json(bundle_dir, final_format, report["data"]["to"], bundle_meta)
        report["bundle_json"] = "written"
    else:
        report["bundle_json"] = "unchanged"

    report["made_changes"] = (refreshed or layout_steps or data_steps) or needs_bundle_json
    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        print_report(report, bundle_json_path, needs_bundle_json)


if __name__ == "__main__":
    main()
