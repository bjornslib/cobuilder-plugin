"""The tie keys of the join: duplicated-code groups that share a base key (slice 1 of review-findings-feedback, epic E1).

Each group here starts at line 1 or 2 of ALPHA, and its start-line text is "a = 1" in every file.
So the groups share one base key, and they share `lines` too. The join sorts them by that same
tie, so the input order decides which group takes the #2 suffix. A missing CLI fails on the
exit-code assertion, never on an import error.
"""
from __future__ import annotations

from _review_findings_support import habit_record, load_record, make_repo, run_join, structure_record

ALPHA = "shared/alpha.py"
BETA = "shared/beta.py"
GAMMA = "shared/gamma.py"
DELTA = "shared/delta.py"
ALPHA_TEXT = "a = 1\nb = 2\nc = 3\nd = 4\n"
BETA_TEXT = "w = 0\na = 1\nb = 2\nc = 3\n"
GAMMA_TEXT = "a = 1\nz = 9\nq = 8\n"
DELTA_TEXT = "a = 1\nr = 7\ns = 6\n"


def _spec(members: list[tuple[str, int, int]], lines: int, tokens: int) -> dict:
    """Return one duplicated-code group in the habit shape, with its identity for the assertions."""
    issues = [{"key": path, "details": {"file": path, "startLine": start, "endLine": end,
                                        "message": "duplicated block", "source": "jscpd"}}
              for path, start, end in members]
    group = {"smell": "duplicated-code", "details": {"lines": lines, "tokens": tokens}, "issues": issues}
    spans = tuple(sorted(members))
    return {"group": group, "id": (spans, lines)}


def _habit(specs: list[dict]) -> dict:
    habit = habit_record([])
    habit["findings"] = [spec["group"] for spec in specs]
    return habit


def _keys_by_group(out) -> dict:
    """Return the final key of each duplicated-code finding, keyed by its locations and its lines."""
    clones = [f for f in load_record(out)["findings"] if f["type"] == "duplicated-code"]
    result = {}
    for finding in clones:
        raw = finding["raw"]
        spans = tuple(sorted((loc.get("key"), loc.get("start"), loc.get("end")) for loc in raw["locations"]))
        result[(spans, raw["lines"])] = finding["key"]
    return result


def _base(keys: list[str]) -> set[str]:
    return {key.split("#")[0] for key in keys}


def test_tied_groups_keep_their_key_in_either_input_order(tmp_path):
    root = make_repo(tmp_path, {ALPHA: ALPHA_TEXT, BETA: BETA_TEXT, GAMMA: GAMMA_TEXT})
    first = _spec([(ALPHA, 1, 3), (BETA, 2, 4)], lines=3, tokens=25)
    second = _spec([(ALPHA, 1, 3), (GAMMA, 1, 3)], lines=3, tokens=30)
    proc_ab, out_ab = run_join(root, _habit([first, second]), structure_record([]), tmp_path / "ab")
    assert proc_ab.returncode == 0, proc_ab.stderr
    proc_ba, out_ba = run_join(root, _habit([second, first]), structure_record([]), tmp_path / "ba")
    assert proc_ba.returncode == 0, proc_ba.stderr
    keys_ab = _keys_by_group(out_ab)
    keys_ba = _keys_by_group(out_ba)
    assert len(keys_ab) == 2 and len(keys_ba) == 2, (keys_ab, keys_ba)
    assert len(_base(list(keys_ab.values()))) == 1, f"fixture did not tie on the base key: {keys_ab}"
    for spec in (first, second):
        assert keys_ab[spec["id"]] == keys_ba[spec["id"]], (
            f"key of group {spec['id']} changed with the input order: AB {keys_ab[spec['id']]}, "
            f"BA {keys_ba[spec['id']]}")
    assert keys_ab[first["id"]] != keys_ab[second["id"]], keys_ab


def test_three_tied_groups_keep_their_keys_in_any_input_order(tmp_path):
    root = make_repo(tmp_path, {ALPHA: ALPHA_TEXT, BETA: BETA_TEXT, GAMMA: GAMMA_TEXT, DELTA: DELTA_TEXT})
    first = _spec([(ALPHA, 1, 3), (BETA, 2, 4)], lines=3, tokens=25)
    second = _spec([(ALPHA, 1, 3), (GAMMA, 1, 3)], lines=3, tokens=30)
    third = _spec([(ALPHA, 1, 3), (DELTA, 1, 3)], lines=3, tokens=35)
    proc_abc, out_abc = run_join(root, _habit([first, second, third]), structure_record([]), tmp_path / "abc")
    assert proc_abc.returncode == 0, proc_abc.stderr
    proc_cba, out_cba = run_join(root, _habit([third, second, first]), structure_record([]), tmp_path / "cba")
    assert proc_cba.returncode == 0, proc_cba.stderr
    keys_abc = _keys_by_group(out_abc)
    keys_cba = _keys_by_group(out_cba)
    assert len(keys_abc) == 3 and len(keys_cba) == 3, (keys_abc, keys_cba)
    base = _base(list(keys_abc.values()))
    assert len(base) == 1, f"fixture did not tie on the base key: {keys_abc}"
    for spec in (first, second, third):
        assert keys_abc[spec["id"]] == keys_cba[spec["id"]], (
            f"key of group {spec['id']} changed with the input order: ABC {keys_abc[spec['id']]}, "
            f"CBA {keys_cba[spec['id']]}")
    assert len(set(keys_abc.values())) == 3, keys_abc
