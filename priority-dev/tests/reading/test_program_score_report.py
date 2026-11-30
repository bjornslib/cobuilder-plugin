"""Slice 9, E4: `probes/program_score_report.py` turns one eval output into the Pi score report and the `pi` entry.

Contract, per `epic-E4-design.md` (slice 9, "Types & Signatures", "Test Plan"). The assumed parts (the path options, the
`- key: value` report lines, the `--check` JSON, the `host` key of a manifest entry) are written out in
`pi_score_support.py`. Every eval output here is made up. No test reaches a model or reads `fixtures/real`.

1. `pass_rule`
2. The `pi` entry
3. The report
4. `--check`
5. Bad input
"""
from __future__ import annotations

import json

import pytest

from pi_score_support import (BASELINE, CLAUDE_ENTRY, FEW, HOLDING, LOW, OTHER_KEY, OTHER_PROGRAM_ENTRY, RESULTS,
                              STALE_PI_ENTRY, TOLERANCE, diff_rows, digest_report, eval_text, facts, gate3_wording,
                              interval_of, load_script, make_rig, mean_score, number, run_main, write_eval)
from brief_support import require


def run_written(tmp_path, per_session, marked=None):
    """Run the script without `--check` on a made-up eval output. Return the rig, the report text, and the module."""
    module = load_script()
    rig = make_rig(tmp_path, per_session)
    out = write_eval(rig, per_session, marked)
    assert run_main(module, rig.args(out)) == 0
    return rig, rig.report.read_text(encoding="utf-8"), module


# ---- 1. pass_rule ---------------------------------------------------------------

def test_pass_rule_takes_a_score_the_rows_and_a_baseline_of_0_654():
    import inspect
    parameters = inspect.signature(load_script().pass_rule).parameters
    assert list(parameters) == ["score", "rows", "baseline"]
    assert parameters["baseline"].default == 0.654


def test_pass_rule_gives_the_difference_and_the_interval_of_the_digest_report():
    rows = diff_rows(HOLDING)
    result = load_script().pass_rule(mean_score(HOLDING), rows)
    assert set(result) == {"diff", "diff_interval", "holds", "gate3_fires"}, f"the keys are {sorted(result)}"
    assert result["diff"] == pytest.approx(mean_score(HOLDING) - BASELINE)
    expected = list(digest_report().interval(rows))
    assert result["diff_interval"] == expected, f"the interval is {result['diff_interval']}, not {expected}"
    assert isinstance(result["diff_interval"], list)


def test_pass_rule_takes_the_baseline_from_its_argument():
    rows = [{"session": f"s{i}", "diff": -0.1} for i in range(6)]
    assert load_script().pass_rule(0.4, rows, baseline=0.5)["diff"] == pytest.approx(-0.1)


def test_an_interval_that_spans_zero_holds():
    result = load_script().pass_rule(mean_score(HOLDING), diff_rows(HOLDING))
    low, high = result["diff_interval"]
    assert low < 0 <= high, f"made-up rows should span zero, the interval is {result['diff_interval']}"
    assert (result["holds"], result["gate3_fires"]) == (True, False)


def test_an_interval_wholly_below_zero_fires_gate_3_and_does_not_hold():
    result = load_script().pass_rule(mean_score(LOW), diff_rows(LOW))
    assert result["diff_interval"][1] < 0, f"the interval is {result['diff_interval']}"
    assert (result["holds"], result["gate3_fires"]) == (False, True)


def test_an_upper_end_of_exactly_zero_holds():
    rows = [{"session": f"s{i}", "diff": 0.0} for i in range(5)]
    result = load_script().pass_rule(BASELINE, rows)
    assert result["diff_interval"] == [0.0, 0.0]
    assert (result["holds"], result["gate3_fires"]) == (True, False)


def test_an_upper_end_just_below_zero_fires_gate_3():
    rows = [{"session": f"s{i}", "diff": -0.001} for i in range(5)]
    result = load_script().pass_rule(BASELINE - 0.001, rows)
    assert (result["holds"], result["gate3_fires"]) == (False, True)


def test_five_sessions_give_an_interval():
    rows = [{"session": f"s{i}", "diff": -0.3} for i in range(5)]
    result = load_script().pass_rule(BASELINE - 0.3, rows)
    assert result["diff_interval"] is not None
    assert result["gate3_fires"] is True


def test_four_sessions_give_no_interval_no_hold_and_no_gate_3():
    rows = [{"session": f"s{i}", "diff": -0.3} for i in range(4)]
    result = load_script().pass_rule(BASELINE - 0.3, rows)
    assert result["diff_interval"] is None
    assert (result["holds"], result["gate3_fires"]) == (False, False)
    assert result["diff"] == pytest.approx(-0.3)


def test_many_stops_of_few_sessions_still_give_no_interval():
    rows = [{"session": f"s{i % 4}", "diff": -0.3} for i in range(40)]
    result = load_script().pass_rule(BASELINE - 0.3, rows)
    assert result["diff_interval"] is None
    assert result["gate3_fires"] is False


# ---- 2. The pi entry -------------------------------------------------------------

def test_the_pi_entry_of_a_holding_score(tmp_path):
    rig, _, module = run_written(tmp_path, HOLDING)
    entry = rig.pi_entry()
    expected = module.pass_rule(mean_score(HOLDING), diff_rows(HOLDING))
    assert entry.get("baseline") is not True, "a Pi entry is never the baseline"
    assert (entry["sessions"], entry["stops"]) == (6, 12)
    assert entry["score"] == pytest.approx(mean_score(HOLDING), abs=TOLERANCE)
    assert entry["diff"] == pytest.approx(expected["diff"], abs=TOLERANCE)
    assert entry["diff_interval"] == pytest.approx(expected["diff_interval"], abs=TOLERANCE)


def test_the_scores_lookup_reads_the_entry_that_the_script_wrote(tmp_path):
    scores = require("priority.reading.program_scores")
    rigs = {}
    for name, sample in (("holds", HOLDING), ("low", LOW), ("few", FEW)):
        (tmp_path / name).mkdir()
        rigs[name] = run_written(tmp_path / name, sample)[0]
    assert scores.score_holds(rigs["holds"].key, "pi", rigs["holds"].scores) is True
    assert scores.score_holds(rigs["low"].key, "pi", rigs["low"].scores) is False
    assert scores.score_holds(rigs["few"].key, "pi", rigs["few"].scores) is False


def test_under_five_sessions_the_entry_has_no_interval(tmp_path):
    rig, _, _ = run_written(tmp_path, FEW)
    entry = rig.pi_entry()
    assert (entry["sessions"], entry["stops"]) == (4, 8)
    assert entry["diff_interval"] is None, f"the entry is {entry}"


def test_the_script_replaces_the_pi_entry_and_changes_nothing_else(tmp_path):
    rig, _, _ = run_written(tmp_path, HOLDING)
    data = rig.scores_data()
    assert data["version"] == 1 and data["baseline"] == BASELINE
    program = data["programs"][rig.key]
    assert program["name"] == "D1"
    assert program["dialects"]["claude-code"] == CLAUDE_ENTRY
    assert program["dialects"]["pi"] != STALE_PI_ENTRY, "the stale pi entry is still there"
    assert data["programs"][OTHER_KEY] == OTHER_PROGRAM_ENTRY
    assert set(data["programs"]) == {rig.key, OTHER_KEY}


def test_a_run_twice_gives_the_same_files(tmp_path):
    rig, report, module = run_written(tmp_path, HOLDING)
    first_scores = rig.scores.read_bytes()
    assert run_main(module, rig.args(tmp_path / "evalD1.txt")) == 0
    assert rig.scores.read_bytes() == first_scores
    assert rig.report.read_text(encoding="utf-8") == report


def test_the_lines_that_the_eval_prints_twice_count_once(tmp_path):
    rig, report, _ = run_written(tmp_path, HOLDING)
    assert facts(report)["stops"] == "12"
    assert rig.pi_entry()["stops"] == 12


def test_a_stop_with_a_judge_error_or_a_model_error_stays_out(tmp_path):
    marked = {"pi-made-up-1": [(3, "judge_error")], "omp-made-up-2": [(3, "model_error")]}
    rig, report, _ = run_written(tmp_path, HOLDING, marked)
    entry = rig.pi_entry()
    assert entry["stops"] == 12, f"an errored stop was counted: {entry}"
    assert entry["score"] == pytest.approx(mean_score(HOLDING), abs=TOLERANCE)
    assert facts(report)["stops"] == "12"


# ---- 3. The report ----------------------------------------------------------------

def test_the_report_of_a_holding_score(tmp_path):
    _, report, module = run_written(tmp_path, HOLDING)
    found = facts(report)
    expected = module.pass_rule(mean_score(HOLDING), diff_rows(HOLDING))
    assert found["result"] == "holds"
    assert (found["sessions"], found["stops"]) == ("6", "12")
    assert (found["pi sessions"], found["omp sessions"]) == ("3", "3")
    assert number(found["score"]) == pytest.approx(mean_score(HOLDING), abs=TOLERANCE)
    assert number(found["baseline"]) == pytest.approx(BASELINE)
    assert number(found["difference"]) == pytest.approx(expected["diff"], abs=TOLERANCE)
    low, high = interval_of(found["interval"])
    assert (low, high) == pytest.approx(tuple(expected["diff_interval"]), abs=TOLERANCE)
    assert number(found["interval width"]) == pytest.approx(expected["diff_interval"][1] - expected["diff_interval"][0],
                                                            abs=2 * TOLERANCE)
    assert gate3_wording() not in report


def test_the_report_of_a_score_that_gate_3_fires_on(tmp_path):
    _, report, module = run_written(tmp_path, LOW)
    found = facts(report)
    expected = module.pass_rule(mean_score(LOW), diff_rows(LOW))
    assert found["result"] == "abort gate 3 fires"
    assert (found["sessions"], found["stops"]) == ("6", "18")
    assert interval_of(found["interval"])[1] < 0
    assert number(found["difference"]) == pytest.approx(expected["diff"], abs=TOLERANCE)
    assert gate3_wording() in report, "the report does not quote the abort condition of goal.json"


def test_the_report_of_a_sample_under_five_sessions_has_no_interval(tmp_path):
    _, report, _ = run_written(tmp_path, FEW)
    found = facts(report)
    assert found["result"] == "no interval"
    assert (found["sessions"], found["stops"]) == ("4", "8")
    assert (found["interval"], found["interval width"]) == ("none", "n/a")
    assert number(found["difference"]) == pytest.approx(mean_score(FEW) - BASELINE, abs=TOLERANCE)
    assert gate3_wording() not in report


def test_the_result_is_one_of_the_three_results(tmp_path):
    for name, sample in (("a", HOLDING), ("b", LOW), ("c", FEW)):
        (tmp_path / name).mkdir()
        _, report, _ = run_written(tmp_path / name, sample)
        assert facts(report)["result"] in RESULTS


def test_the_report_counts_the_sessions_of_each_host_from_the_manifest(tmp_path):
    sample = {"pi-made-up-1": [0.6, 0.7], "pi-made-up-2": [0.5, 0.6], "pi-made-up-3": [0.7, 0.8],
              "pi-made-up-4": [0.6, 0.6], "omp-made-up-1": [0.65, 0.7]}
    _, report, _ = run_written(tmp_path, sample)
    found = facts(report)
    assert (found["sessions"], found["pi sessions"], found["omp sessions"]) == ("5", "4", "1")


def test_the_report_holds_no_text_of_the_eval_output_but_the_numbers(tmp_path):
    rig = make_rig(tmp_path, HOLDING)
    out = rig.root / "evalD1.txt"
    out.write_text(eval_text(HOLDING) + "note: a made-up sentence about a private session\n", encoding="utf-8")
    assert run_main(load_script(), rig.args(out)) == 0
    assert "private session" not in rig.report.read_text(encoding="utf-8")


# ---- 4. --check ----------------------------------------------------------------------

def test_check_writes_nothing_and_prints_the_numbers_of_the_entry(tmp_path, capsys):
    module = load_script()
    rig = make_rig(tmp_path, HOLDING)
    out = write_eval(rig, HOLDING)
    before = rig.scores.read_bytes()
    assert run_main(module, rig.args(out, "--check")) == 0
    printed = json.loads(capsys.readouterr().out)
    assert rig.scores.read_bytes() == before, "--check changed the scores file"
    assert not rig.report.exists(), "--check wrote the report"
    assert run_main(module, rig.args(out)) == 0
    entry = rig.pi_entry()
    assert printed["sessions"] == entry["sessions"] and printed["stops"] == entry["stops"]
    assert printed["score"] == pytest.approx(entry["score"], abs=TOLERANCE)
    assert printed["diff"] == pytest.approx(entry["diff"], abs=TOLERANCE)
    assert printed["diff_interval"] == pytest.approx(entry["diff_interval"], abs=TOLERANCE)
    assert (printed["holds"], printed["gate3_fires"]) == (True, False)


def test_check_prints_gate_3_and_a_null_interval_for_the_other_two_results(tmp_path, capsys):
    module = load_script()
    for name, sample, expected in (("low", LOW, (False, True, False)), ("few", FEW, (False, False, True))):
        (tmp_path / name).mkdir()
        rig = make_rig(tmp_path / name, sample)
        assert run_main(module, rig.args(write_eval(rig, sample), "--check")) == 0
        printed = json.loads(capsys.readouterr().out)
        assert (printed["holds"], printed["gate3_fires"], printed["diff_interval"] is None) == expected


# ---- 5. Bad input ---------------------------------------------------------------------

def test_an_eval_output_with_no_score_line_is_an_error_and_writes_nothing(tmp_path):
    rig = make_rig(tmp_path, HOLDING)
    out = rig.root / "evalD1.txt"
    out.write_text("eval all\nsessions: 6\njudge errors: 0\n", encoding="utf-8")
    before = rig.scores.read_bytes()
    assert run_main(load_script(), rig.args(out)) != 0
    assert rig.scores.read_bytes() == before and not rig.report.exists()


def test_a_session_that_the_manifest_does_not_hold_is_an_error_and_writes_nothing(tmp_path):
    rig = make_rig(tmp_path, HOLDING)
    out = write_eval(rig, {**HOLDING, "pi-not-in-manifest": [0.5, 0.5]})
    before = rig.scores.read_bytes()
    assert run_main(load_script(), rig.args(out)) != 0
    assert rig.scores.read_bytes() == before and not rig.report.exists()
