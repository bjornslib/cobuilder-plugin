#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Keep the text of an open rubric out of the record index.

A rubric is blind until its slice closes. `seal_open_rubrics` empties the body of
each rubric whose slice is not completed. `build_index.py` calls it on every
build. `migrate_bundle.py` calls `seal_index_files` on a bundle that an older
build wrote, so the files the viewer fetches hold no open rubric text.

The migration touches one field only: `body_md` of a rubric entity whose slice is
not completed. It leaves every other byte of the entities as they were, and it
does not rebuild the index.

A bundle with no `story.json`, such as a build-only bundle, cannot pass
`migrate_bundle.py`. Seal it with this script:

    uv run index_seal.py --bundle-dir <bundle> [--dry-run]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

INDEX_JS_PREFIX = "window.INDEX = "


def seal_open_rubrics(rubrics: list[dict], slices: list[dict]) -> list[dict]:
    """Empty the body of each rubric whose slice is not completed.

    The rubric is blind until the slice closes. A rubric with no slice entity
    stays sealed. The id, title, n, feature_slug, and source_path stay.
    """
    closed = {entity["id"] for entity in slices if entity["state"] == "completed"}
    return [rubric if rubric["id"] in closed else {**rubric, "body_md": ""} for rubric in rubrics]


def count_sealed(before: list[dict], after: list[dict]) -> int:
    return sum(1 for old, new in zip(before, after) if old.get("body_md") != new.get("body_md"))


def seal_index(index: dict) -> int:
    """Seal the rubrics of an index in place. Return how many bodies it emptied."""
    entities = index.get("entities", {})
    before = entities.get("rubric", [])
    after = seal_open_rubrics(before, entities.get("slice", []))
    entities["rubric"] = after
    return count_sealed(before, after)


def seal_json_file(path: Path, dry_run: bool) -> int:
    """Seal `index.json`. Return how many bodies were, or would be, emptied."""
    index = json.loads(path.read_text())
    count = seal_index(index)
    if count and not dry_run:
        path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    return count


def seal_js_file(path: Path, dry_run: bool) -> int:
    """Seal `index.js`, which holds `window.INDEX = <json>;`. Return the count."""
    text = path.read_text()
    if not text.startswith(INDEX_JS_PREFIX):
        return 0
    index = json.loads(text[len(INDEX_JS_PREFIX) :].rstrip().removesuffix(";"))
    count = seal_index(index)
    if count and not dry_run:
        path.write_text(f"{INDEX_JS_PREFIX}{json.dumps(index, ensure_ascii=False)};\n")
    return count


def seal_index_files(bundle_dir: Path, dry_run: bool) -> int:
    """Seal `data/index.json` and `data/index.js` of a bundle.

    Return the number of rubric bodies that the run emptied, or would empty on a
    dry run. A bundle with no index returns 0. A file that is not valid JSON
    stops the run with its error, because a half-sealed bundle is unsafe.
    """
    data_dir = bundle_dir / "data"
    counts = [0]
    if (data_dir / "index.json").is_file():
        counts.append(seal_json_file(data_dir / "index.json", dry_run))
    if (data_dir / "index.js").is_file():
        counts.append(seal_js_file(data_dir / "index.js", dry_run))
    return max(counts)


def main() -> None:
    parser = argparse.ArgumentParser(description="Empty the body of each open rubric in a bundle index.")
    parser.add_argument("--bundle-dir", required=True)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    count = seal_index_files(Path(args.bundle_dir).resolve(), args.dry_run)
    verb = "would seal" if args.dry_run else "sealed"
    print(f"{verb} {count} open rubric body(ies)")


if __name__ == "__main__":
    main()
