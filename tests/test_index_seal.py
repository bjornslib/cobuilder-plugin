"""Tests for the seal of open rubrics in a bundle that an older build wrote.

An index of schema 1.5 holds the text of every rubric, and the viewer fetches
`data/index.json` and `data/index.js`. `migrate_bundle.py` empties the body of
each rubric whose slice is not completed, in both files. It changes no other
field, and a second run changes nothing.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "shared"))

import _bundle_meta  # noqa: E402
import index_seal  # noqa: E402
import migrate_bundle as mb  # noqa: E402

OPEN_TEXT = "SECRET criterion of an open slice"
CLOSED_TEXT = "Criterion of a closed slice"


def rubric(n: int, text: str) -> dict:
    return {"id": f"widget/{n}", "feature_slug": "widget", "n": n, "title": f"Rubric {n}", "body_md": text, "source_path": f"r{n}.md"}


def slice_of(n: int, state: str) -> dict:
    return {"id": f"widget/{n}", "feature": "widget", "n": n, "title": f"Slice {n}", "state": state, "score": "—", "attempts": 0}


def old_index() -> dict:
    return {
        "schema_version": "1.5",
        "entities": {
            "slice": [slice_of(1, "completed"), slice_of(2, "planned"), slice_of(3, "in_progress")],
            "rubric": [rubric(1, CLOSED_TEXT), rubric(2, OPEN_TEXT), rubric(3, OPEN_TEXT), rubric(4, OPEN_TEXT)],
        },
        "joins": {},
    }


def make_bundle(tmp_path: Path) -> Path:
    bundle_dir = tmp_path / "bundle"
    (bundle_dir / "data").mkdir(parents=True)
    meta = {
        "bundle_format": _bundle_meta.CURRENT_BUNDLE_FORMAT,
        "schema_version": _bundle_meta.SCHEMA_VERSION,
        "min_reader_schema": _bundle_meta.SCHEMA_VERSION,
        "generators": {"cobuilder-architect": "9.9.9"},
    }
    story = {"meta": {"schema_version": _bundle_meta.SCHEMA_VERSION}, "world": {"districts": []}, "timeline": []}
    (bundle_dir / "bundle.json").write_text(json.dumps(meta))
    (bundle_dir / "data" / "story.json").write_text(json.dumps(story))
    index = old_index()
    (bundle_dir / "data" / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    (bundle_dir / "data" / "index.js").write_text(f"window.INDEX = {json.dumps(index, ensure_ascii=False)};\n")
    return bundle_dir


def migrate(bundle_dir: Path, *flags: str) -> None:
    sys.argv = ["migrate_bundle.py", "--bundle-dir", str(bundle_dir), *flags]
    mb.main()


def read_json(bundle_dir: Path) -> dict:
    return json.loads((bundle_dir / "data" / "index.json").read_text())


def read_js(bundle_dir: Path) -> dict:
    return json.loads((bundle_dir / "data" / "index.js").read_text().removeprefix("window.INDEX = ").rstrip().removesuffix(";"))


def test_migration_removes_every_open_rubric_text_from_both_data_files(tmp_path):
    bundle_dir = make_bundle(tmp_path)
    migrate(bundle_dir)
    for name in ("index.json", "index.js"):
        assert OPEN_TEXT not in (bundle_dir / "data" / name).read_text(), name
    for index in (read_json(bundle_dir), read_js(bundle_dir)):
        bodies = {r["n"]: r["body_md"] for r in index["entities"]["rubric"]}
        assert bodies == {1: CLOSED_TEXT, 2: "", 3: "", 4: ""}


def test_migration_changes_no_other_field(tmp_path):
    bundle_dir = make_bundle(tmp_path)
    migrate(bundle_dir)
    expected = old_index()
    for r in expected["entities"]["rubric"]:
        if r["n"] != 1:
            r["body_md"] = ""
    assert read_json(bundle_dir) == expected
    assert read_js(bundle_dir) == expected


def test_a_second_run_seals_nothing_and_writes_no_byte(tmp_path, capsys):
    bundle_dir = make_bundle(tmp_path)
    migrate(bundle_dir)
    first = {name: (bundle_dir / "data" / name).read_bytes() for name in ("index.json", "index.js")}
    capsys.readouterr()
    migrate(bundle_dir, "--json")
    report = json.loads(capsys.readouterr().out)
    assert report["index"] == {"sealed_rubrics": 0}
    assert {name: (bundle_dir / "data" / name).read_bytes() for name in first} == first


def test_dry_run_reports_the_count_and_writes_nothing(tmp_path, capsys):
    bundle_dir = make_bundle(tmp_path)
    before = (bundle_dir / "data" / "index.json").read_bytes()
    migrate(bundle_dir, "--dry-run", "--json")
    report = json.loads(capsys.readouterr().out)
    assert report["index"] == {"sealed_rubrics": 3}
    assert (bundle_dir / "data" / "index.json").read_bytes() == before


def test_a_bundle_with_no_index_still_migrates(tmp_path, capsys):
    bundle_dir = make_bundle(tmp_path)
    (bundle_dir / "data" / "index.json").unlink()
    (bundle_dir / "data" / "index.js").unlink()
    migrate(bundle_dir, "--json")
    assert json.loads(capsys.readouterr().out)["index"] == {"sealed_rubrics": 0}


def test_a_rubric_with_no_slice_entity_stays_sealed():
    index = {"entities": {"slice": [], "rubric": [rubric(7, OPEN_TEXT)]}}
    assert index_seal.seal_index(index) == 1
    assert index["entities"]["rubric"][0]["body_md"] == ""
