#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Verify a Codebase Odyssey bundle for completeness. Read-only, no side effects.

Artifact key names (stable, used in --json output):
  baseline:
    story      - data/story.json parses and schema_version is a known value
                 (see _bundle_meta.SCHEMA_VERSION_KNOWN)
    inventory  - inventory.yaml exists with >=1 context
    viewer     - viewer/index.html exists
    bundle.format - <bundle-dir>/bundle.json's bundle_format equals the plugin's
                 _bundle_meta.CURRENT_BUNDLE_FORMAT. "missing" when bundle.json
                 doesn't exist (pre-versioning bundle), "stale:<N>"/"too-new:<N>"
                 otherwise. Run migrate_bundle.py to fix "missing"/"stale".
    bundle.schema - bundle.json's schema_version and story.json's
                 meta.schema_version agree and both equal the plugin's current
                 _bundle_meta.SCHEMA_VERSION. "missing" when either side is
                 absent, "mismatch:<a>!=<b>" when they disagree,
                 "stale:<N>"/"too-new:<N>" when they agree but differ from
                 current. Run migrate_bundle.py to fix "missing"/"stale".
    design.stage - every design in data/index.json carries a stage in
                 _bundle_meta.DESIGN_STAGES. "invalid:<id>=<stage>,..." names
                 the designs that no Work board lane shows. "unread:<id>,..." names
                 the designs with a null stage and stage_source "unread". Absent when
                 index.json is absent. Required, never optional.
    prose.budget - no authored field in data/designs.js or data/story.json is over
                 twice its word cap in prose_budget.py (the ceiling). "over:<n> <first
                 three>" names the fields. Required.
    prose.soft   - the fields over a cap but under the ceiling. Optional: a warning.
  per PR (nested under "prs"."<N>"):
    timeline               - timeline entry for this PR exists
    narrative.<level>      - non-empty `narration` for each of the 4 levels
                              (intent, problem_solution, architecture, file_changes)
    adr.<id>                - each id in this entry's adrs[] exists in data/adrs.json
                              (missing data/adrs.json => every adr check is "missing")
    asset.level-1/2/3       - WebP exists and is >1KB
    diagram.level-1/2/3     - data/diagrams/pr{N}-level{L}.mmd exists, is non-empty
                              after stripping whitespace and `%%` comment lines, and
                              its first meaningful line starts with the level's
                              required diagram type (C4Container / sequenceDiagram /
                              classDiagram)
    audio.<level>           - wav exists; only checked for levels with a non-empty
                              `voice` script in story.json
    diffs                   - data/diffs-pr{N}.js exists. Reported but optional:
                              the diff dumps are reproducible from git and no
                              longer committed (see .gitignore)
    intent                  - submit mode's captured author intent: a dict with a
                              non-empty `problem`. "empty" when the dict is there
                              but `problem` is not.
    assessment              - submit mode's architecture assessment: a dict whose
                              `verdict` is sound/concerns/rework and which answers
                              all three questions. "incomplete" when a question
                              block is absent, "wrong-verdict:<v>" otherwise.
    designs                 - data/designs.js assigns window.DESIGNS to an object.
                              "missing" when the file is absent (foreign fixtures
                              and old self bundles). Optional unless
                              --require-review, same as intent/assessment.

  `asset.*` and `diagram.*` are always computed and reported, but which family is
  REQUIRED for a passing/"ok" run is controlled by `--art image|diagram|both`
  (default `image`, matching pre-diagram behavior). The non-gating family's keys
  are listed under a per-section `"_optional"` key (JSON) or marked `(optional)`
  in the table; their real status is still reported, not hidden.

  `intent`/`assessment`/`designs` follow the same reported-but-optional rule,
  and are optional by DEFAULT — every bundle generated before submit or design
  mode existed has none of them, and a bundle must not start failing because
  the plugin grew a new mode. `--require-review` promotes them to required,
  which is what submit mode passes to confirm its own run landed. A fixture
  without designs.js keeps passing when the flag is off.

Exit 0 iff every REQUIRED artifact is "ok" (see `--art` and `--require-review`
above). Never writes anything.

Usage:
    uv run verify_bundle.py --bundle-dir <bundle>
    uv run verify_bundle.py --bundle-dir <bundle> --prs 73,75 --json
    uv run verify_bundle.py --bundle-dir <bundle> --art diagram --json
    uv run verify_bundle.py --bundle-dir <bundle> --prs 73 --require-review --json
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boundary_check
import prose_budget
from _bundle_meta import CURRENT_BUNDLE_FORMAT, DESIGN_STAGES, SCHEMA_VERSION, SCHEMA_VERSION_KNOWN

LEVEL_KEYS = ["intent", "problem_solution", "architecture", "file_changes"]
MIN_ASSET_BYTES = 1024
DIAGRAM_TYPE_BY_LEVEL = {1: "C4Container", 2: "sequenceDiagram", 3: "classDiagram"}
# skills/odyssey/references/review-mode.md §8 and §3.
ASSESSMENT_VERDICTS = {"sound", "concerns", "rework"}
ASSESSMENT_QUESTIONS = ("sensible", "maintainability", "pattern")
# Key prefixes for submit mode's two artifacts and the optional designs
# projection. Optional unless --require-review; no other artifact key starts
# with these strings.
REVIEW_PREFIXES = ("intent", "assessment", "designs")


def count_inventory_contexts(text: str) -> int:
    in_contexts = False
    count = 0
    for line in text.splitlines():
        stripped = line.strip()
        if stripped == "contexts:":
            in_contexts = True
            continue
        if not in_contexts:
            continue
        if stripped.startswith("- "):
            count += 1
    return count


def version_tuple(value: str) -> tuple[int, ...]:
    """Best-effort numeric ordering for a dotted version string ("1.10" >
    "1.2"). Falls back to (0,) for anything that doesn't parse, which sorts
    below every real version — callers only use this to pick "stale" vs
    "too-new" once two values are already known to differ."""
    try:
        return tuple(int(part) for part in str(value).split("."))
    except (ValueError, AttributeError):
        return (0,)


def check_bundle_json(bundle_dir: Path, story: dict | None) -> dict[str, str]:
    """bundle.format / bundle.schema — see the docstring's Artifact key names
    block for the exact status vocabulary."""
    results: dict[str, str] = {}
    bundle_json_path = bundle_dir / "bundle.json"

    if not bundle_json_path.exists():
        results["bundle.format"] = "missing"
        results["bundle.schema"] = "missing"
        return results

    try:
        bundle_meta = json.loads(bundle_json_path.read_text())
    except json.JSONDecodeError:
        results["bundle.format"] = "missing"
        results["bundle.schema"] = "missing"
        return results

    bundle_format = bundle_meta.get("bundle_format")
    if not isinstance(bundle_format, int):
        results["bundle.format"] = "missing"
    elif bundle_format == CURRENT_BUNDLE_FORMAT:
        results["bundle.format"] = "ok"
    elif bundle_format < CURRENT_BUNDLE_FORMAT:
        results["bundle.format"] = f"stale:{bundle_format}"
    else:
        results["bundle.format"] = f"too-new:{bundle_format}"

    bundle_schema = bundle_meta.get("schema_version")
    story_schema = (story or {}).get("meta", {}).get("schema_version")
    if not bundle_schema or not story_schema:
        results["bundle.schema"] = "missing"
    elif bundle_schema != story_schema:
        results["bundle.schema"] = f"mismatch:{bundle_schema}!={story_schema}"
    elif bundle_schema == SCHEMA_VERSION:
        results["bundle.schema"] = "ok"
    elif version_tuple(bundle_schema) < version_tuple(SCHEMA_VERSION):
        results["bundle.schema"] = f"stale:{bundle_schema}"
    else:
        results["bundle.schema"] = f"too-new:{bundle_schema}"

    return results


def check_boundary_stale(bundle_dir: Path) -> str:
    repo = bundle_dir.parent.parent
    stale = [i for i, s in boundary_check.check(repo, [])[0] if s != "ok"]
    return "ok" if not stale else "stale:" + ",".join(stale)


# Commits a recorded scan base may sit behind HEAD before the scan is stale.
STALE_HABIT_COMMITS = 200


def check_habit_smells(bundle_dir: Path) -> str | None:
    """habit.smells — the mechanical-smells scan in the repo's review dir.

    "ok" when the report exists, its run completed, and its branch base is at
    most 200 commits behind HEAD. "stale" past 200. "incomplete" when the
    recorded run did not finish. None when the report is not there, so a repo
    that has never run the scan keeps passing. Optional, never gating."""
    path = bundle_dir.parent.parent / "docs" / "architecture" / "review" / "habit-smells.json"
    try:
        data = json.loads(path.read_text())
    except (OSError, json.JSONDecodeError):
        return None
    if not data.get("run_complete"):
        return "incomplete"
    behind = data.get("commits_behind", 0)
    if not isinstance(behind, int) or behind < 0:
        return "incomplete"
    return "ok" if behind <= STALE_HABIT_COMMITS else f"stale:{behind}"


def check_baseline(bundle_dir: Path) -> tuple[dict[str, str], dict | None]:
    results: dict[str, str] = {}

    story_path = bundle_dir / "data" / "story.json"
    story: dict | None = None
    if not story_path.exists():
        results["story"] = "missing"
    else:
        try:
            parsed = json.loads(story_path.read_text())
        except json.JSONDecodeError:
            results["story"] = "invalid-json"
        else:
            story = parsed
            version = parsed.get("meta", {}).get("schema_version")
            results["story"] = "ok" if version in SCHEMA_VERSION_KNOWN else f"unknown-schema-version:{version}"

    results.update(check_bundle_json(bundle_dir, story))

    inventory_path = bundle_dir / "inventory.yaml"
    if not inventory_path.exists():
        results["inventory"] = "missing"
    else:
        count = count_inventory_contexts(inventory_path.read_text())
        results["inventory"] = "ok" if count >= 1 else "empty"

    viewer_path = bundle_dir / "viewer" / "index.html"
    results["viewer"] = "ok" if viewer_path.exists() else "missing"
    results["designs"] = check_designs(bundle_dir)
    design_stage = check_design_stages(bundle_dir)
    if design_stage is not None:
        results["design.stage"] = design_stage
    results["prose.budget"], results["prose.soft"] = check_prose_budget(bundle_dir, story)
    results["boundary.stale"] = check_boundary_stale(bundle_dir)
    habit = check_habit_smells(bundle_dir)
    if habit is not None:
        results["habit.smells"] = habit

    return results, story


def parse_window_object(text: str, name: str) -> dict | None:
    """Return the object assigned to window.<name>, or None if the file is not
    that assignment of a JSON object."""
    prefix = f"window.{name} ="
    stripped = text.strip()
    if not stripped.startswith(prefix):
        return None
    payload = stripped[len(prefix):].strip()
    if payload.endswith(";"):
        payload = payload[:-1].strip()
    try:
        value = json.loads(payload)
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


def check_designs(bundle_dir: Path) -> str:
    """"ok" when data/designs.js assigns window.DESIGNS to an object.
    "missing" when the file is absent. "invalid" when it is present but not
    that assignment. Absence is the fixture case and must stay optional."""
    path = bundle_dir / "data" / "designs.js"
    if not path.exists():
        return "missing"
    try:
        text = path.read_text()
    except OSError:
        return "invalid"
    return "ok" if parse_window_object(text, "DESIGNS") is not None else "invalid"


def check_design_stages(bundle_dir: Path) -> str | None:
    """"ok" when every design in data/index.json carries a stage that a Work board
    lane reads. "invalid:<id>=<stage>,..." names each design that does not, because
    such a design appears in no lane. "unread:<id>,..." names each design with a null
    stage and a stage_source of "unread", because the tracker could not be read. None when index.json is absent or unreadable,
    so a fixture without an index keeps passing. Unlike `designs`, this key is
    required: a hidden design is a defect, not a missing optional projection."""
    path = bundle_dir / "data" / "index.json"
    try:
        designs = json.loads(path.read_text())["entities"]["design"]
    except (OSError, json.JSONDecodeError, KeyError, TypeError):
        return None
    unread = [d.get("id") for d in designs if d.get("stage") is None and d.get("stage_source") == "unread"]
    bad = [
        f"{d.get('id')}={d.get('stage')}"
        for d in designs
        if d.get("stage") not in DESIGN_STAGES and d.get("id") not in unread
    ]
    if bad:
        return "invalid:" + ",".join(bad)
    return "unread:" + ",".join(unread) if unread else "ok"


def check_prose_budget(bundle_dir: Path, story: dict | None) -> tuple[str, str]:
    """Return (ceiling, soft). The ceiling key is "ok" when no authored field is over
    twice its word cap, and "over:<n> <first three>" names the count and the first
    fields over. It is required. The soft key reports the fields over a cap but under
    the ceiling, and it is optional: a cap warns, because the fix is sometimes to keep
    a point. The records read are the designs in data/designs.js and every timeline
    entry in story.json. The caps are in `prose_budget.py`."""
    over: list[str] = []
    path = bundle_dir / "data" / "designs.js"
    if path.exists():
        try:
            designs = parse_window_object(path.read_text(), "DESIGNS") or {}
        except OSError:
            designs = {}
        for name, record in sorted(designs.items()):
            over += prose_budget.design_overages(record, f"{name}.")
    over += prose_budget.story_overages(story)
    soft, hard = prose_budget.split_overages(over)

    def report(lines: list[str]) -> str:
        return "ok" if not lines else f"over:{len(lines)} " + "; ".join(lines[:3])

    return report(hard), report(soft)


def load_adrs(bundle_dir: Path) -> dict | None:
    adrs_path = bundle_dir / "data" / "adrs.json"
    if not adrs_path.exists():
        return None
    try:
        return json.loads(adrs_path.read_text())
    except json.JSONDecodeError:
        return None


def check_diagram_file(bundle_dir: Path, pr_num: int, level: int) -> str:
    """"ok" when the .mmd exists, has a meaningful (non-blank, non-`%%`-comment)
    line, and that first meaningful line starts with the level's required
    diagram type. "missing" when absent or empty. "wrong-type" when present
    with content but the header doesn't match."""
    path = bundle_dir / "data" / "diagrams" / f"pr{pr_num}-level{level}.mmd"
    if not path.exists():
        return "missing"
    text = path.read_text()
    if not text.strip():
        return "missing"
    first_meaningful = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("%%"):
            continue
        first_meaningful = line
        break
    if first_meaningful is None:
        return "missing"
    required = DIAGRAM_TYPE_BY_LEVEL[level]
    return "ok" if first_meaningful.startswith(required) else "wrong-type"


def optional_prefixes_for_art(art: str) -> tuple[str, ...]:
    """Key prefixes that are reported but not required for a passing run,
    given --art. 'image' (default) keeps pre-diagram behavior: asset.* is
    required, diagram.* is informational only."""
    if art == "image":
        return ("diagram.",)
    if art == "diagram":
        return ("asset.",)
    return ()  # "both": nothing optional


def check_intent(entry: dict | None) -> str:
    """"ok" when submit mode's interview left a `problem` behind. An `intent`
    block with no `problem` is a half-written interview, not a valid one."""
    intent = (entry or {}).get("intent")
    if not isinstance(intent, dict) or not intent:
        return "missing"
    return "ok" if intent.get("problem") else "empty"


def check_assessment(entry: dict | None) -> str:
    """"ok" when the block carries a known verdict and answers all three
    questions in review-mode.md §3. Shape only — nothing here judges whether
    the answers are any good."""
    assessment = (entry or {}).get("assessment")
    if not isinstance(assessment, dict) or not assessment:
        return "missing"
    verdict = assessment.get("verdict")
    if verdict not in ASSESSMENT_VERDICTS:
        return f"wrong-verdict:{verdict}"
    for question in ASSESSMENT_QUESTIONS:
        block = assessment.get(question)
        if not isinstance(block, dict) or not block.get("answer"):
            return "incomplete"
    return "ok"


def check_pr(bundle_dir: Path, story: dict | None, adrs: dict | None, pr_num: int) -> dict[str, str]:
    results: dict[str, str] = {}

    entry = None
    if story is not None:
        for item in story.get("timeline", []):
            if item.get("pr") == pr_num:
                entry = item
                break
    results["timeline"] = "ok" if entry is not None else "missing"

    levels = (entry or {}).get("levels", {})
    for level_key in LEVEL_KEYS:
        level = levels.get(level_key)
        narration = level.get("narration") if isinstance(level, dict) else None
        results[f"narrative.{level_key}"] = "ok" if narration else "missing"

    adr_ids = (entry or {}).get("adrs") or []
    for adr_id in adr_ids:
        if adrs is None:
            results[f"adr.{adr_id}"] = "missing"
        elif adr_id in adrs:
            results[f"adr.{adr_id}"] = "ok"
        else:
            results[f"adr.{adr_id}"] = "missing"

    for i in (1, 2, 3):
        asset_path = bundle_dir / "assets" / f"pr-{pr_num}" / f"level-{i}.webp"
        if not asset_path.exists():
            results[f"asset.level-{i}"] = "missing"
        elif asset_path.stat().st_size <= MIN_ASSET_BYTES:
            results[f"asset.level-{i}"] = "too-small"
        else:
            results[f"asset.level-{i}"] = "ok"

    for i in (1, 2, 3):
        results[f"diagram.level-{i}"] = check_diagram_file(bundle_dir, pr_num, i)

    for level_key in LEVEL_KEYS:
        level = levels.get(level_key)
        voice = level.get("voice") if isinstance(level, dict) else None
        if not voice:
            continue
        wav_path = bundle_dir / "data" / "audio" / f"pr{pr_num}_{level_key}.wav"
        results[f"audio.{level_key}"] = "ok" if wav_path.exists() else "missing"

    diffs_path = bundle_dir / "data" / f"diffs-pr{pr_num}.js"
    results["diffs"] = "ok" if diffs_path.exists() else "missing"

    results["intent"] = check_intent(entry)
    results["assessment"] = check_assessment(entry)

    return results


def all_ok(results: dict[str, str], optional_prefixes: tuple[str, ...] = ()) -> bool:
    # An unread design is named, not invalid, so "unread:<ids>" passes. "invalid:" fails.
    return all(
        v == "ok" or (k == "design.stage" and v.startswith("unread:"))
        for k, v in results.items()
        if not k.startswith(optional_prefixes)
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bundle-dir", required=True, help="bundle dir to verify (e.g. <repo>/.cobuilder-architect/self)")
    parser.add_argument("--prs", default=None, help="comma-separated PR numbers (default: all timeline PRs)")
    parser.add_argument("--json", action="store_true", help="emit machine-readable JSON instead of a table")
    parser.add_argument(
        "--art",
        choices=["image", "diagram", "both"],
        default="image",
        help="which scene-art family is REQUIRED for a passing run: 'image' "
        "(asset.* required, diagram.* informational — default, matches "
        "pre-diagram behavior), 'diagram' (diagram.* required, asset.* "
        "informational), or 'both' (both required)",
    )
    parser.add_argument(
        "--require-review",
        action="store_true",
        help="require submit mode's intent/assessment blocks for a passing run. "
        "Off by default so a bundle generated before submit mode existed keeps "
        "passing; submit mode passes it to confirm its own run landed",
    )
    args = parser.parse_args()

    optional_prefixes = optional_prefixes_for_art(args.art) + ("diffs", "prose.soft", "boundary.stale", "habit.smells")
    if not args.require_review:
        optional_prefixes += REVIEW_PREFIXES

    bundle_dir = Path(args.bundle_dir).resolve()
    if not bundle_dir.exists():
        print(
            f"error: bundle dir {bundle_dir} does not exist.\n"
            f"remediation: run extract_story.py --bundle-dir {bundle_dir} first.",
            file=sys.stderr,
        )
        sys.exit(1)

    baseline, story = check_baseline(bundle_dir)
    adrs = load_adrs(bundle_dir)

    if args.prs:
        pr_nums = sorted({int(x.strip()) for x in args.prs.split(",") if x.strip()})
    elif story is not None:
        pr_nums = sorted(item["pr"] for item in story.get("timeline", []))
    else:
        pr_nums = []

    prs_results: dict[str, dict[str, str]] = {}
    for pr_num in pr_nums:
        prs_results[str(pr_num)] = check_pr(bundle_dir, story, adrs, pr_num)

    # Baseline keys (story/inventory/viewer) are never subject to --art — only
    # the per-PR asset.*/diagram.* families are conditionally optional.
    ok = all_ok(baseline, optional_prefixes) and all(
        all_ok(r, optional_prefixes) for r in prs_results.values()
    )

    def optional_keys(results: dict[str, str]) -> list[str]:
        return sorted(k for k in results if k.startswith(optional_prefixes))

    if args.json:
        baseline_out: dict[str, object] = dict(baseline)
        baseline_out["_optional"] = optional_keys(baseline)
        prs_out = {
            pr_num: {**results, "_optional": optional_keys(results)}
            for pr_num, results in prs_results.items()
        }
        # `art` and `require_review` both decide what counts as optional, so the
        # JSON reports each of them next to the results they shaped.
        payload = {
            "art": args.art,
            "require_review": args.require_review,
            "baseline": baseline_out,
            "prs": prs_out,
        }
        print(json.dumps(payload, indent=2, ensure_ascii=False))
    else:
        review_note = ", review required" if args.require_review else ""
        print(f"Baseline (--art {args.art}{review_note})")
        print("--------")
        baseline_optional = set(optional_keys(baseline))
        for key, status in baseline.items():
            marker = "(optional)" if key in baseline_optional else "(required)"
            print(f"  {key:<20} {status:<12} {marker}")
        for pr_num, results in prs_results.items():
            header = f"PR #{pr_num}"
            print(f"\n{header}")
            print("-" * len(header))
            optional = set(optional_keys(results))
            for key, status in results.items():
                marker = "(optional)" if key in optional else "(required)"
                print(f"  {key:<20} {status:<12} {marker}")
        print(f"\nOverall: {'OK' if ok else 'FAIL'}")

    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
