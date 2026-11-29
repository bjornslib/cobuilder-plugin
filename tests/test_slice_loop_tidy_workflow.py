"""The scripted loop returns the confirmed structure items of each passed slice (structure-tidy-step/E1, slice 6).

Contract under test:

- VALIDATE_SCHEMA has a structure array. Each item holds label, key, and scope.
- When VALIDATE passes a slice, the workflow result carries the confirmed
  structure items of that slice under the structure field of its passed entry.
  Accepted and dismissed items stay out of that list.

The cases run slice-loop.js under node with fake agents. The fake VALIDATE reply
carries a structure list, which the shared harness of _slice_loop_support.py
does not send, so this file adds that one field to the same harness.
"""
from __future__ import annotations

import json
import shutil
import subprocess

import pytest

from _slice_loop_support import HARNESS_JS, SHA_A, SLICE_LOOP_JS, calls, first

SLUG = "structure-tidy-step"
SLICE_6 = "The loop text runs a tidy slice"
ARGS = {
    "slug": SLUG,
    "testCommand": "uv run pytest tests -q",
    "slices": [
        {
            "id": 6,
            "name": SLICE_6,
            "goal": "The loop text routes confirmed structure findings to tidy slices.",
            "epicId": "E1",
            "epicDesignExists": True,
        }
    ],
}
STRUCTURE = [
    {"label": "confirmed", "key": "name-stem-cluster|src/app|widget", "scope": "epic"},
    {"label": "accepted", "key": "generic-name|src/app|utils", "scope": "epic"},
    {"label": "confirmed", "key": "crowded-folder|src/app", "scope": "outside"},
    {"label": "dismissed", "key": "duplicate-block|src/app/a.py|src/app/b.py", "scope": "epic"},
]
CONFIRMED = {("name-stem-cluster|src/app|widget", "epic"), ("crowded-folder|src/app", "outside")}


def _patched_harness() -> str:
    """Return the shared harness with the VALIDATE reply carrying scenario.structures for each slice."""
    old_setup = "const verdicts = [...(scenario.validateVerdicts || [])];"
    old_reply = "      guidance: verdict === 'PASS' ? '' : 'fix the gap',"
    assert old_setup in HARNESS_JS and old_reply in HARNESS_JS, "the shared harness changed; update this patch"
    patched = HARNESS_JS.replace(
        old_setup,
        old_setup + "\nconst structures = scenario.structures || {};",
    ).replace(
        old_reply,
        old_reply + "\n      structure: structures[sliceIdOf(prompt)] || [],",
    )
    return patched


def run_structure_loop(tmp_path) -> dict:
    """Run slice-loop.js for slice 6 with a PASS whose Structure block holds STRUCTURE."""
    if shutil.which("node") is None:
        pytest.skip("node is not on PATH; skipping the run of slice-loop.js")
    harness = tmp_path / "harness.mjs"
    harness.write_text(_patched_harness(), encoding="utf-8")
    scenario = tmp_path / "scenario.json"
    scenario.write_text(
        json.dumps({
            "args": ARGS,
            "sliceBases": {"6": SHA_A},
            "validateVerdicts": [],
            "branches": {},
            "structures": {"6": STRUCTURE},
        }),
        encoding="utf-8",
    )
    run = subprocess.run(
        ["node", str(harness), str(SLICE_LOOP_JS), str(scenario)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=120,
        check=False,
    )
    assert run.returncode == 0, f"node exited {run.returncode}: {run.stderr}"
    record = json.loads(run.stdout)
    assert record["error"] is None, f"slice-loop.js raised an error: {record['error']}"
    return record


def test_validate_schema_has_a_structure_array_of_label_key_scope_items(tmp_path):
    record = run_structure_loop(tmp_path)
    schema = first(record, "implement:validate", 6)["opts"]["schema"]
    structure = schema.get("properties", {}).get("structure")
    assert structure is not None, "VALIDATE_SCHEMA has no structure property"
    assert structure.get("type") == "array", f"structure is not an array: {structure}"
    item = structure.get("items", {})
    for field in ("label", "key", "scope"):
        assert field in item.get("properties", {}), f"structure items have no {field} property: {item}"
        assert field in item.get("required", []), f"structure items do not require {field}: {item}"


def test_passed_slice_result_carries_its_confirmed_structure_items(tmp_path):
    record = run_structure_loop(tmp_path)
    assert calls(record, "implement:validate", 6), "VALIDATE did not run for slice 6"
    passed = record["result"]["passed"]
    assert [entry["id"] for entry in passed] == [6], f"expected slice 6 to pass, got {passed}"
    returned = passed[0].get("structure")
    assert returned is not None, f"the passed entry of slice 6 has no structure field: {passed[0]}"
    labels = {item.get("label") for item in returned}
    assert labels <= {"confirmed"}, f"the result holds items that are not confirmed: {labels}"
    got = {(item.get("key"), item.get("scope")) for item in returned}
    assert got == CONFIRMED, f"the confirmed items are {sorted(got)}, expected {sorted(CONFIRMED)}"
