"""Slice 7: a slice branch in the integration branch reads integrated.

The command `portfolio_report.py integration` runs local git. It writes the names of the branch refs that
`claude/sn-pov-build` holds into the `integration` section of `.cobuilder/merged-pull-requests.json`.
The fold matches each name to the `slice_branch` pattern of a member. The fixture is the repo of
`_portfolio_corpus.py`. Its member alpha holds the pattern `claude/sn-w3-n{n}`, and its member beta holds
`claude/sn-w4-n{n}`. Its tracker holds alpha/1 and beta/11 as closed, alpha/2 as in progress, and beta/13
as open. With no integration evidence, alpha/1 reads validated and beta/11 reads validated.
"""
from __future__ import annotations

import json
import re
import subprocess

import _portfolio_corpus as corpus
import _portfolio_git_support as gitsup
from _portfolio_corpus import PORTFOLIO, REPORT_SCRIPT

EVIDENCE_FILE = ".cobuilder/merged-pull-requests.json"
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}")
ALPHA_PATTERN = "claude/sn-w3-n{n}"
BETA_PATTERN = "claude/sn-w4-n{n}"


# ---- helpers ----


def _repo(tmp_path):
    """The corpus repo, with the integration branch and the slice patterns in the portfolio file."""
    tmp_path.mkdir(parents=True, exist_ok=True)
    repo = corpus.make_portfolio_repo(tmp_path)
    path = repo / "docs" / "architecture" / "portfolios" / PORTFOLIO / "portfolio.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["integration_branch"] = gitsup.INTEGRATION
    patterns = {"alpha": ALPHA_PATTERN, "beta": BETA_PATTERN}
    for member in data["members"]:
        if member["program"] in patterns:
            member["slice_branch"] = patterns[member["program"]]
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    gitsup.git(repo, "add", ".")
    gitsup.git(repo, "commit", "-q", "-m", "portfolio file names the integration branch")
    gitsup.start_integration(repo)
    return repo


def _merge(repo, branch: str, subject: str | None = None) -> None:
    gitsup.merge_branch(repo, branch, subject or f"Merge {branch} (attempt 10)")


def _integration(repo, *extra: str) -> subprocess.CompletedProcess[str]:
    return corpus.run_report(repo, "integration", *extra)


def _integrated(repo, *extra: str) -> subprocess.CompletedProcess[str]:
    result = _integration(repo, *extra)
    assert result.returncode == 0, f"integration exit {result.returncode}: {result.stderr}{result.stdout}"
    return result


def _section(repo) -> dict:
    path = repo / EVIDENCE_FILE
    assert path.is_file(), "the evidence file is missing"
    data = json.loads(path.read_text(encoding="utf-8"))
    assert "integration" in data, f"no integration section in {sorted(data)}"
    return data["integration"]


def _entity(repo) -> dict:
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"--json exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads(result.stdout)


def _slice(entity: dict, slice_id: str) -> dict:
    return next(row for row in entity["slices"] if row["id"] == slice_id)


def _state(entity: dict, slice_id: str) -> str:
    return _slice(entity, slice_id)["state"]


def _drift_of(entity: dict, slice_id: str) -> list[dict]:
    return [line for line in entity.get("drift", []) if line.get("id") == slice_id]


def _edit_tracker(tmp_path, slice_id: str, lifecycle: str) -> None:
    path = tmp_path / "corpus" / "slices.json"
    rows = json.loads(path.read_text(encoding="utf-8"))
    next(r for r in rows if r["id"] == slice_id)["lifecycle"] = lifecycle
    path.write_text(json.dumps(rows), encoding="utf-8")


# ---- the command writes the integration section ----


def test_integration_writes_the_branch_the_tip_and_the_merge_count(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    _merge(repo, "claude/sn-w4-n11")
    result = _integration(repo)
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    section = _section(repo)
    assert section["branch"] == gitsup.INTEGRATION
    assert section["tip"] == gitsup.git(repo, "rev-parse", gitsup.INTEGRATION)
    assert section["merge_commits"] == gitsup.merge_count(repo) == 2
    assert DATE.match(str(section["fetched"])), section


def test_integration_writes_the_refs_that_the_branch_holds(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    gitsup.unmerged_branch(repo, "claude/sn-w3-n3")
    _integrated(repo)
    refs = _section(repo)["merged_refs"]
    assert "claude/sn-w3-n1" in refs, refs
    assert "claude/sn-w3-n3" not in refs, f"a branch that the integration branch lacks is listed: {refs}"


def test_integration_does_not_warn_on_a_full_clone(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    result = _integrated(repo)
    assert "shallow" not in (result.stdout + result.stderr).lower(), result.stdout + result.stderr


def test_integration_keeps_the_pull_request_section(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    held = [{"number": 6, "headRefName": "feature/x", "mergedAt": "2026-12-10T08:30:00Z"}]
    fetch = subprocess.run(
        ["uv", "run", str(REPORT_SCRIPT), "evidence"],
        cwd=repo, input=json.dumps(held), capture_output=True, text=True, timeout=180, check=False,
    )
    assert fetch.returncode == 0, f"evidence exit {fetch.returncode}: {fetch.stderr}{fetch.stdout}"
    _integrated(repo)
    data = json.loads((repo / EVIDENCE_FILE).read_text(encoding="utf-8"))
    assert [p["number"] for p in data.get("pull_requests", [])] == [6], data
    assert "claude/sn-w3-n1" in data["integration"]["merged_refs"]


def test_integration_rewrites_its_own_section_on_each_run(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    _integrated(repo)
    _merge(repo, "claude/sn-w4-n11")
    _integrated(repo)
    section = _section(repo)
    assert section["merge_commits"] == 2
    assert {"claude/sn-w3-n1", "claude/sn-w4-n11"} <= set(section["merged_refs"])


def test_the_branch_option_names_another_integration_branch(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    gitsup.git(repo, "checkout", "-q", "-b", "claude/sn-alt", gitsup.INTEGRATION)
    gitsup.merge_branch(repo, "claude/sn-w4-n12", "Merge n12 into the other branch", into="claude/sn-alt")
    _integrated(repo, "--branch", "claude/sn-alt")
    section = _section(repo)
    assert section["branch"] == "claude/sn-alt"
    assert "claude/sn-w4-n12" in section["merged_refs"]
    assert "claude/sn-w4-n12" not in gitsup.git(repo, "branch", "--merged", gitsup.INTEGRATION)


# ---- a merged slice branch reads integrated ----


def test_a_merged_slice_branch_reads_integrated(tmp_path):
    repo = _repo(tmp_path)
    assert _state(_entity(repo), "alpha/1") == "validated"
    _merge(repo, "claude/sn-w3-n1", "Merge claude/sn-w3-n1 (N1 attempt 10)")
    _integrated(repo)
    entity = _entity(repo)
    assert _state(entity, "alpha/1") == "integrated"
    assert _drift_of(entity, "alpha/1") == [], "a closed tracker slice is not behind the branch"


def test_a_slice_that_is_not_in_the_branch_keeps_its_state(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    _integrated(repo)
    entity = _entity(repo)
    assert _state(entity, "beta/11") == "validated"
    assert _state(entity, "beta/12") == "validated"


def test_an_integrated_slice_moves_from_validated_to_integrated_in_the_counts(tmp_path):
    repo = _repo(tmp_path)
    before = _entity(repo)["totals"]["slices"]
    _merge(repo, "claude/sn-w3-n1")
    _merge(repo, "claude/sn-w4-n11")
    _integrated(repo)
    after = _entity(repo)["totals"]["slices"]
    assert after["integrated"] == before["integrated"] + 2 == 2
    assert after["validated"] == before["validated"] - 2
    assert after["total"] == before["total"]


def test_a_ref_matches_only_the_pattern_of_its_own_member(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w4-n1")
    _integrated(repo)
    assert _state(_entity(repo), "alpha/1") == "validated"


def test_the_subject_of_a_merge_changes_nothing(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1", "Merge claude/sn-w3-n3 (N3 attempt 1), and nothing about slice one")
    _integrated(repo)
    entity = _entity(repo)
    assert _state(entity, "alpha/1") == "integrated"
    assert _state(entity, "alpha/3") == "planned"


def test_a_plain_subject_gives_the_same_states_as_the_custom_subject(tmp_path):
    states = []
    for index, subject in enumerate(("Merge claude/sn-w3-n1 (N1 attempt 10)", "ship it")):
        repo = _repo(tmp_path / f"run{index}")
        _merge(repo, "claude/sn-w3-n1", subject)
        _integrated(repo)
        states.append({row["id"]: row["state"] for row in _entity(repo)["slices"]})
    assert states[0] == states[1]
    assert states[0]["alpha/1"] == "integrated"


# ---- a deleted ref reads validated ----


def test_a_deleted_ref_reads_validated(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    gitsup.delete_branch(repo, "claude/sn-w3-n1")
    _integrated(repo)
    section = _section(repo)
    assert "claude/sn-w3-n1" not in section["merged_refs"]
    assert section["merge_commits"] == 1
    assert _state(_entity(repo), "alpha/1") == "validated"


# ---- how a ref name matches a slice number ----


def test_a_remote_prefix_drops_before_the_match(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w4-n11")
    gitsup.add_remote_ref(repo, "claude/sn-w4-n11")
    gitsup.delete_branch(repo, "claude/sn-w4-n11")
    _integrated(repo)
    assert "origin/claude/sn-w4-n11" in _section(repo)["merged_refs"]
    assert _state(_entity(repo), "beta/11") == "integrated"


def test_a_number_with_a_leading_zero_matches_the_integer(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n01")
    _integrated(repo)
    assert _state(_entity(repo), "alpha/1") == "integrated"


def test_a_ref_that_matches_no_pattern_is_ignored(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "feature/other-work")
    _merge(repo, "claude/sn-w3-nine")
    result = _integrated(repo)
    entity = _entity(repo)
    assert entity["totals"]["slices"]["integrated"] == 0
    assert "error" not in (result.stdout + result.stderr).lower()


# ---- a shallow clone warns ----


def test_a_shallow_clone_warns(tmp_path):
    source = _repo(tmp_path / "source")
    _merge(source, "claude/sn-w3-n1")
    _merge(source, "claude/sn-w4-n11")
    clone = tmp_path / "clone"
    subprocess.run(
        ["git", "clone", "-q", "--depth", "1", f"file://{source}", str(clone)],
        check=True, capture_output=True, timeout=60,
    )
    assert gitsup.git(clone, "rev-parse", "--is-shallow-repository") == "true"
    result = _integration(clone, "--branch", gitsup.INTEGRATION)
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    shown = (result.stdout + result.stderr).lower()
    assert "warn" in shown and "shallow" in shown, f"no shallow warning:\n{shown}"
    assert (clone / EVIDENCE_FILE).is_file(), "a shallow clone still writes the evidence file"


# ---- the report prints the merge count beside the matched count ----


def test_the_report_prints_the_merge_count_beside_the_matched_count(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    _merge(repo, "claude/sn-w4-n11")
    _merge(repo, "feature/other-work")
    _integrated(repo)
    assert gitsup.merge_count(repo) == 3
    lines = corpus.run_report(repo, PORTFOLIO).stdout.splitlines()
    shown = [
        line for line in lines
        if "integration" in line.lower() and "merge" in line.lower()
        and re.search(r"\b3\b", line) and re.search(r"\b2\b", line)
    ]
    assert shown, "no line names the integration evidence with 3 merge commits and 2 matched slices:\n" + "\n".join(lines)


def test_the_gap_shows_when_a_ref_is_deleted(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n1")
    _merge(repo, "claude/sn-w4-n11")
    gitsup.delete_branch(repo, "claude/sn-w3-n1")
    _integrated(repo)
    lines = corpus.run_report(repo, PORTFOLIO).stdout.splitlines()
    shown = [
        line for line in lines
        if "integration" in line.lower() and "merge" in line.lower()
        and re.search(r"\b2\b", line) and re.search(r"\b1\b", line)
    ]
    assert shown, "no line shows 2 merge commits beside 1 matched slice:\n" + "\n".join(lines)


# ---- a tracker slice that is behind the branch ----


def test_an_open_tracker_slice_in_the_branch_keeps_its_state_and_shows_one_drift_line(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w4-n13")
    _integrated(repo)
    entity = _entity(repo)
    assert _state(entity, "beta/13") == "planned"
    lines = _drift_of(entity, "beta/13")
    assert len(lines) == 1, f"expected one drift line for beta/13, got {entity.get('drift')}"
    repair = lines[0]["repair"]
    assert "tracker.py set-slice-state beta/13 closed" in repair, repair
    assert "--score" in repair and "--attempts" in repair, repair


def test_an_in_progress_tracker_slice_in_the_branch_keeps_its_state_and_shows_one_drift_line(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w3-n2")
    _integrated(repo)
    entity = _entity(repo)
    assert _state(entity, "alpha/2") == "in progress"
    lines = _drift_of(entity, "alpha/2")
    assert len(lines) == 1, f"expected one drift line for alpha/2, got {entity.get('drift')}"
    assert "set-slice-state alpha/2 closed" in lines[0]["repair"]


def test_the_drift_line_changes_no_count(tmp_path):
    repo = _repo(tmp_path)
    before = _entity(repo)["totals"]["slices"]
    _merge(repo, "claude/sn-w4-n13")
    _integrated(repo)
    assert _entity(repo)["totals"]["slices"] == before


def test_the_text_report_shows_the_repair_command_of_the_drift_line(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w4-n13")
    _integrated(repo)
    text = corpus.run_report(repo, PORTFOLIO).stdout
    assert "tracker.py set-slice-state beta/13 closed" in text, text


def test_a_tracker_slice_that_closes_ends_the_drift_line(tmp_path):
    repo = _repo(tmp_path)
    _merge(repo, "claude/sn-w4-n13")
    _integrated(repo)
    _edit_tracker(tmp_path, "beta/13", "closed")
    entity = _entity(repo)
    assert _state(entity, "beta/13") == "integrated"
    assert _drift_of(entity, "beta/13") == []
