"""Slice 6: a merged pull request reads merged only for a whole closed epic.

The command `portfolio_report.py evidence` reads the `gh pr list` JSON on standard input and writes
the `pull_requests` section of `.cobuilder/merged-pull-requests.json`. The fold reads that section.
A slice reads `merged` when a matched merged pull request covers its epic and every slice of the
epic that is not cut reads closed. Otherwise the slice reads `validated` and the epic carries
`partial merge`. The fixture is the repo of `_portfolio_corpus.py`. Its epic beta/E1 holds two
closed slices, and its epic alpha/E1 holds one closed slice, one in progress, and one open.
"""
from __future__ import annotations

import json
import re
import subprocess

import _portfolio_corpus as corpus
from _portfolio_corpus import PORTFOLIO, REPORT_SCRIPT

EVIDENCE_FILE = ".cobuilder/merged-pull-requests.json"
MERGED_AT = "2026-12-10T08:30:00Z"
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}")


# ---- helpers ----


def _pr(number: int, head: str) -> dict:
    return {"number": number, "headRefName": head, "mergedAt": MERGED_AT}


def _fetch(repo, pull_requests, *, raw: str | None = None) -> subprocess.CompletedProcess[str]:
    """Run `portfolio_report.py evidence` with the gh JSON on standard input."""
    return subprocess.run(
        ["uv", "run", str(REPORT_SCRIPT), "evidence"],
        cwd=repo, input=raw if raw is not None else json.dumps(pull_requests),
        capture_output=True, text=True, timeout=180, check=False,
    )


def _fetched(repo, pull_requests) -> None:
    result = _fetch(repo, pull_requests)
    assert result.returncode == 0, f"evidence exit {result.returncode}: {result.stderr}{result.stdout}"


def _entity(repo, *extra: str) -> dict:
    result = corpus.run_report(repo, PORTFOLIO, "--json", *extra)
    assert result.returncode == 0, f"--json exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads(result.stdout)


def _slice(entity: dict, slice_id: str) -> dict:
    return next(row for row in entity["slices"] if row["id"] == slice_id)


def _epic(entity: dict, epic_id: str) -> dict:
    return next(row for row in entity["epics"] if row["id"] == epic_id)


def _states(entity: dict, *slice_ids: str) -> list[str]:
    return [_slice(entity, slice_id)["state"] for slice_id in slice_ids]


def _numbers(rows: list) -> list[int]:
    return [row["number"] if isinstance(row, dict) else row for row in rows]


def _edit(tmp_path, name: str, change) -> None:
    path = tmp_path / "corpus" / name
    rows = json.loads(path.read_text(encoding="utf-8"))
    change(rows)
    path.write_text(json.dumps(rows), encoding="utf-8")


def _set_slice(tmp_path, slice_id: str, lifecycle: str, **envelope) -> None:
    def change(rows):
        row = next(r for r in rows if r["id"] == slice_id)
        row["lifecycle"] = lifecycle
        kept = {k: v for k, v in row["envelope"].items() if k in ("feature", "n", "title")}
        row["envelope"] = {**kept, **envelope}

    _edit(tmp_path, "slices.json", change)


def _track(tmp_path, number: int, *epic_ids: str) -> None:
    row = {
        "id": f"pr-{number}", "kind": "pr", "parent": None, "blocked_by": [], "lifecycle": "closed",
        "assignee": None, "envelope": {}, "external_ref": f"gh-{number}", "tracks": list(epic_ids),
    }
    _edit(tmp_path, "prs.json", lambda rows: rows.append(row))


def _epic_branch(tmp_path, epic_id: str, branch: str) -> None:
    def change(rows):
        next(r for r in rows if r["id"] == epic_id)["envelope"]["branch"] = branch

    _edit(tmp_path, "epics.json", change)


def _goal(repo, program: str, epics: list[dict]) -> None:
    folder = repo / "docs" / "architecture" / "designs" / program
    folder.mkdir(parents=True, exist_ok=True)
    goal = {"name": program, "title": program.title(), "outcome": "x", "epics": epics}
    (folder / "goal.json").write_text(json.dumps(goal), encoding="utf-8")


def _assert_beta_e1_merged(entity: dict) -> None:
    assert _states(entity, "beta/11", "beta/12") == ["merged", "merged"]
    assert _epic(entity, "beta/E1")["state"] == "merged"


def _assert_beta_e1_not_merged(entity: dict) -> None:
    assert _states(entity, "beta/11", "beta/12") == ["validated", "validated"]
    assert _epic(entity, "beta/E1")["state"] == "validated"


# ---- the evidence command writes the section ----


def test_evidence_writes_the_pull_request_section_from_standard_input(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    result = _fetch(repo, [_pr(6, "design/beta/first"), _pr(9, "feature/other")])
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    path = repo / EVIDENCE_FILE
    assert path.is_file(), "the evidence file is missing"
    data = json.loads(path.read_text(encoding="utf-8"))
    assert [(p["number"], p["headRefName"]) for p in data["pull_requests"]] == [
        (6, "design/beta/first"), (9, "feature/other"),
    ]
    assert all(p["mergedAt"].startswith("2026-12-10") for p in data["pull_requests"])


def test_evidence_adds_the_fetched_date_and_the_limit(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    assert _fetch(repo, [_pr(6, "feature/x")]).returncode == 0
    data = json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))
    assert DATE.match(str(data.get("fetched"))), data
    assert data["limit"] == 500


def test_evidence_keeps_only_the_number_the_head_branch_and_the_merge_date(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    noisy = {**_pr(6, "feature/x"), "title": "Tracks: E1", "body": "Tracks: E1", "author": {"login": "someone"}}
    assert _fetch(repo, [noisy]).returncode == 0
    data = json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))
    assert [set(p) for p in data["pull_requests"]] == [{"number", "headRefName", "mergedAt"}]


def test_evidence_keeps_the_integration_section(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    held = {
        "branch": "claude/sn-pov-build", "tip": "abc123", "fetched": "2026-12-01",
        "merge_commits": 41, "merged_refs": ["claude/sn-w3-n29", "origin/claude/sn-w3-n30"],
    }
    (repo / EVIDENCE_FILE).write_text(json.dumps({"integration": held}), encoding="utf-8")
    assert _fetch(repo, [_pr(6, "feature/x")]).returncode == 0
    data = json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))
    assert data["integration"] == held
    assert [p["number"] for p in data["pull_requests"]] == [6]


def test_evidence_rewrites_its_own_section_on_each_run(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    assert _fetch(repo, [_pr(6, "feature/x"), _pr(7, "feature/y")]).returncode == 0
    assert _fetch(repo, [_pr(8, "feature/z")]).returncode == 0
    data = json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))
    assert [p["number"] for p in data["pull_requests"]] == [8]


def test_evidence_of_an_empty_list_writes_an_empty_section(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    result = _fetch(repo, [])
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    data = json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))
    assert data["pull_requests"] == []


def test_evidence_warns_when_the_list_is_as_long_as_the_limit(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    result = _fetch(repo, [_pr(n, f"feature/n{n}") for n in range(1, 501)])
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    shown = (result.stdout + result.stderr).lower()
    assert "warn" in shown and "500" in shown, f"no limit warning:\n{shown}"
    assert len(json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))["pull_requests"]) == 500


def test_evidence_does_not_warn_below_the_limit(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    result = _fetch(repo, [_pr(n, f"feature/n{n}") for n in range(1, 500)])
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    assert "warn" not in (result.stdout + result.stderr).lower(), result.stdout + result.stderr


# ---- the four ways a pull request reaches an epic ----


def test_a_tracks_list_of_a_tracker_record_matches_an_epic(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    _assert_beta_e1_merged(_entity(repo))


def test_a_head_branch_that_equals_the_tracker_epic_branch_matches(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _epic_branch(tmp_path, "beta/E1", "feature/beta-one")
    _fetched(repo, [_pr(6, "feature/beta-one")])
    _assert_beta_e1_merged(_entity(repo))


def test_a_head_branch_that_equals_the_goal_json_epic_branch_matches(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _goal(repo, "beta", [{"id": "E1", "slug": "beta-first", "branch": "feature/beta-goal"}, {"id": "E2", "slug": "beta-second"}])
    _fetched(repo, [_pr(6, "feature/beta-goal")])
    _assert_beta_e1_merged(_entity(repo))


def test_a_design_program_slug_head_branch_matches(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _goal(repo, "beta", [{"id": "E1", "slug": "beta-first"}, {"id": "E2", "slug": "beta-second"}])
    _fetched(repo, [_pr(6, "design/beta/beta-first")])
    _assert_beta_e1_merged(_entity(repo))


def test_a_design_head_branch_with_another_slug_matches_nothing(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _goal(repo, "beta", [{"id": "E1", "slug": "beta-first"}, {"id": "E2", "slug": "beta-second"}])
    _fetched(repo, [_pr(6, "design/beta/no-such-slug")])
    _assert_beta_e1_not_merged(_entity(repo))


def test_a_head_branch_that_matches_no_epic_merges_nothing(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _fetched(repo, [_pr(6, "feature/unrelated")])
    entity = _entity(repo)
    _assert_beta_e1_not_merged(entity)
    assert entity["totals"]["slices"]["merged"] == 0


def test_the_title_and_the_body_of_a_pull_request_match_nothing(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    noisy = {**_pr(6, "feature/unrelated"), "title": "Tracks: beta/E1", "body": "Tracks: E1, beta/E1"}
    result = _fetch(repo, [noisy])
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    _assert_beta_e1_not_merged(_entity(repo))


def test_a_tracks_match_comes_before_a_branch_match(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _set_slice(tmp_path, "beta/13", "closed", score=0.8)
    _set_slice(tmp_path, "beta/14", "closed", score=0.8)
    _goal(repo, "beta", [{"id": "E1", "slug": "beta-first"}, {"id": "E2", "slug": "beta-second"}])
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "design/beta/beta-second")])
    entity = _entity(repo)
    assert _states(entity, "beta/11", "beta/12") == ["merged", "merged"]
    assert _states(entity, "beta/13", "beta/14") == ["validated", "validated"]


def test_two_pull_requests_on_two_epics_merge_both(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _set_slice(tmp_path, "beta/13", "closed", score=0.8)
    _set_slice(tmp_path, "beta/14", "closed", score=0.8)
    _track(tmp_path, 6, "beta/E1")
    _track(tmp_path, 7, "beta/E2")
    _fetched(repo, [_pr(6, "feature/a"), _pr(7, "feature/b")])
    entity = _entity(repo)
    assert _states(entity, "beta/11", "beta/12", "beta/13", "beta/14") == ["merged"] * 4
    assert entity["totals"]["slices"]["merged"] == 4


def test_two_pull_requests_on_one_epic_count_each_slice_once(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _track(tmp_path, 7, "beta/E1")
    _fetched(repo, [_pr(6, "feature/a"), _pr(7, "feature/b")])
    entity = _entity(repo)
    assert entity["totals"]["slices"]["merged"] == 2
    assert [r["id"] for r in entity["slices"]].count("beta/11") == 1


# ---- a whole closed epic reads merged ----


def test_a_merged_pull_request_on_a_closed_epic_reads_every_slice_merged(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    entity = _entity(repo)
    _assert_beta_e1_merged(entity)
    assert "partial merge" not in _epic(entity, "beta/E1")["marks"]


def test_a_merged_slice_carries_the_label_tracker_and_merged_pull_request(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    entity = _entity(repo)
    assert [_slice(entity, s)["evidence"] for s in ("beta/11", "beta/12")] == ["tracker and merged pull request"] * 2


def test_a_merged_epic_sits_in_the_done_board_state(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    assert _epic(_entity(repo), "beta/E1")["board_state"] == "done"


def test_a_cut_slice_does_not_hold_the_epic_open(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _set_slice(tmp_path, "beta/13", "closed", score=0.8)
    _set_slice(tmp_path, "beta/14", "closed", outcome="skipped", reason="not needed")
    _track(tmp_path, 7, "beta/E2")
    _fetched(repo, [_pr(7, "feature/b")])
    entity = _entity(repo)
    assert _states(entity, "beta/13", "beta/14") == ["merged", "cut"]
    assert _epic(entity, "beta/E2")["state"] == "merged"
    assert "partial merge" not in _epic(entity, "beta/E2")["marks"]


def test_a_merge_changes_the_member_row_and_the_totals(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    entity = _entity(repo)
    beta = next(m for m in entity["members"] if m["program"] == "beta")
    assert beta["slices"]["merged"] == 2 and beta["slices"]["validated"] == 0 and beta["slices"]["planned"] == 2
    assert entity["totals"]["slices"]["merged"] == 2
    assert entity["totals"]["slices"]["validated"] == 1
    assert entity["totals"]["epics"]["merged"] == 1


def test_the_text_report_headline_counts_the_merged_slices(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}"
    lines = [line for line in result.stdout.splitlines() if re.search(r"\d+ of \d+ slices", line)]
    assert len(lines) == 1, result.stdout
    assert re.search(r"\b2 of 11 slices", lines[0]), lines[0]
    assert re.search(r"\b1 validated\b", lines[0]), lines[0]


# ---- an epic with an open slice reads validated and carries partial merge ----


def test_a_merged_pull_request_on_an_epic_with_an_open_slice_reads_validated(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "alpha/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    entity = _entity(repo)
    assert _states(entity, "alpha/1", "alpha/2", "alpha/3") == ["validated", "in progress", "planned"]
    assert entity["totals"]["slices"]["merged"] == 0


def test_the_epic_with_an_open_slice_carries_partial_merge(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "alpha/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    epic = _epic(_entity(repo), "alpha/E1")
    assert "partial merge" in epic["marks"], epic
    assert epic["state"] == "in progress"


def test_an_epic_with_a_slice_that_has_no_record_carries_partial_merge(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "alpha/E3")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    entity = _entity(repo)
    assert _states(entity, "alpha/6", "alpha/7", "alpha/8") == ["unknown", "cut", "in progress"]
    assert "partial merge" in _epic(entity, "alpha/E3")["marks"]


def test_a_partial_merge_mark_sits_on_the_matched_epic_only(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "alpha/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    entity = _entity(repo)
    held = [row["id"] for row in entity["epics"] if "partial merge" in row["marks"]]
    assert held == ["alpha/E1"]


def test_a_cut_epic_stays_cut_when_a_pull_request_matches_it(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "omega/E1")
    _fetched(repo, [_pr(6, "feature/unrelated")])
    entity = _entity(repo)
    assert _states(entity, "omega/41", "omega/42", "omega/43") == ["cut"] * 3
    assert _epic(entity, "omega/E1")["state"] == "cut"


# ---- the evidence header and the unmatched list ----


def test_the_entity_names_the_date_of_the_evidence_file(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _fetched(repo, [_pr(6, "feature/unrelated")])
    fetched = json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))["fetched"]
    assert _entity(repo)["evidence"]["merged_pull_requests"] == fetched


def test_an_unmatched_pull_request_lists_in_the_entity(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "feature/matched"), _pr(9, "feature/unmatched")])
    entity = _entity(repo)
    assert _numbers(entity["unmatched_pull_requests"]) == [9]


def test_an_unmatched_pull_request_lists_in_the_text_report(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _fetched(repo, [_pr(9, "feature/unmatched")])
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}"
    assert "feature/unmatched" in result.stdout, result.stdout


def test_a_matched_pull_request_is_not_unmatched(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    _fetched(repo, [_pr(6, "feature/matched")])
    assert _numbers(_entity(repo)["unmatched_pull_requests"]) == []


# ---- a truncated or missing evidence file warns and reads no merge ----


def test_a_truncated_evidence_file_warns_and_reads_no_merge(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    (repo / EVIDENCE_FILE).write_text('{"fetched": "2026-12-14", "limit": 500, "pull_requests": [{"num', encoding="utf-8")
    entity = _entity(repo)
    _assert_beta_e1_not_merged(entity)
    assert entity["evidence"]["merged_pull_requests"] is None
    assert any("pull request" in w.lower() or "evidence" in w.lower() for w in entity["warnings"]), entity["warnings"]


def test_an_evidence_file_that_the_option_names_and_lacks_warns_and_reads_no_merge(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    entity = _entity(repo, "--evidence", str(tmp_path / "absent.json"))
    _assert_beta_e1_not_merged(entity)
    assert entity["evidence"]["merged_pull_requests"] is None
    assert any("pull request" in w.lower() or "evidence" in w.lower() for w in entity["warnings"]), entity["warnings"]


def test_the_option_reads_the_evidence_file_that_it_names(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    _track(tmp_path, 6, "beta/E1")
    other = tmp_path / "other.json"
    other.write_text(json.dumps({"fetched": "2026-12-14", "limit": 500, "pull_requests": [_pr(6, "feature/x")]}), encoding="utf-8")
    _assert_beta_e1_merged(_entity(repo, "--evidence", str(other)))
