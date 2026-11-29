"""Structure tests for the tidy replay harness, slice 10 of E1 (structure-tidy-step).

The harness lives in docs/plans/structure-tidy-step/replay/. It holds three files:

- make_seed.py builds the seed repo. It has at least two packages, and a boundary record
  whose forbidden_dependencies names the other package. That package holds a helper.
- tasks.py holds SLICES, at least six (task, test) pairs, and FOLLOW_ONS, at least three
  (task, hidden test) pairs. A follow-on needs a name that an earlier slice wrote.
- run_one.py parses the condition on or off and a run number. It writes result.json
  with write_result(run_dir, measured).

These tests check structure only. They never run claude.

Run with: uv run pytest tests/test_tidy_replay_harness.py -q
"""
from __future__ import annotations

import ast
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
REPLAY_DIR = REPO_ROOT / "docs" / "plans" / "structure-tidy-step" / "replay"
TASKS_PATH = REPLAY_DIR / "tasks.py"
MAKE_SEED_PATH = REPLAY_DIR / "make_seed.py"
RUN_ONE_PATH = REPLAY_DIR / "run_one.py"

RESULT_KEYS = (
    "condition",
    "run",
    "slices_passed",
    "follow_on_results",
    "follow_on_resolve_rate",
    "tidy_slices",
    "tidy_seconds",
    "tidy_tokens",
)


def _load(name: str, path: Path):
    assert path.is_file(), f"missing harness file: {path}"
    spec = importlib.util.spec_from_file_location(f"tidy_replay_{name}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _test_functions(source: str) -> list[str]:
    tree = ast.parse(source)
    return [
        node.name
        for node in tree.body
        if isinstance(node, ast.FunctionDef) and node.name.startswith("test_")
    ]


def _shop_names(source: str) -> set[str]:
    names: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ImportFrom) and node.module:
            if node.module == "shop" or node.module.startswith("shop."):
                names.update(alias.name for alias in node.names)
    return names


def _forbidden_targets(record: Path) -> set[str]:
    data = yaml.safe_load(record.read_text()) or {}
    return {str(pattern).split("/")[0] for pattern in data.get("forbidden_dependencies") or []}


def _packages(root: Path) -> list[str]:
    return sorted(
        init.parent.name for init in root.glob("*/__init__.py") if init.parent.name != "tests"
    )


def _build_seed(tmp_path: Path, mode: str) -> Path:
    assert MAKE_SEED_PATH.is_file(), f"missing harness file: {MAKE_SEED_PATH}"
    dest = tmp_path / f"seed-{mode}"
    proc = subprocess.run(
        [sys.executable, str(MAKE_SEED_PATH), str(dest), mode],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    return dest


def test_slices_hold_at_least_six_task_and_test_pairs():
    tasks = _load("tasks", TASKS_PATH)
    assert len(tasks.SLICES) >= 6, f"SLICES holds {len(tasks.SLICES)} entries"
    for index, entry in enumerate(tasks.SLICES, 1):
        assert isinstance(entry, (tuple, list)) and len(entry) == 2, (
            f"slice {index} is not a (task, test) pair"
        )
        task, test = entry
        assert isinstance(task, str) and task.strip(), f"slice {index} has no task text"
        assert _test_functions(test), f"slice {index} holds no test_ function"


def test_follow_ons_hold_at_least_three_hidden_tests():
    tasks = _load("tasks", TASKS_PATH)
    assert len(tasks.FOLLOW_ONS) >= 3, f"FOLLOW_ONS holds {len(tasks.FOLLOW_ONS)} entries"
    for index, entry in enumerate(tasks.FOLLOW_ONS, 1):
        assert isinstance(entry, (tuple, list)) and len(entry) == 2, (
            f"follow-on {index} is not a (task, hidden test) pair"
        )
        task, hidden = entry
        assert isinstance(task, str) and task.strip(), f"follow-on {index} has no task text"
        assert _test_functions(hidden), f"follow-on {index} holds no test_ function"


def test_each_follow_on_uses_a_name_an_earlier_slice_tests():
    tasks = _load("tasks", TASKS_PATH)
    earlier: set[str] = set()
    for _task, test in tasks.SLICES:
        earlier |= _shop_names(test)
    assert earlier, "no slice test imports a name from the shop package"
    for index, (_task, hidden) in enumerate(tasks.FOLLOW_ONS, 1):
        assert _shop_names(hidden) & earlier, (
            f"follow-on {index} uses no shop name that an earlier slice tests"
        )


def test_seed_has_two_packages_and_a_boundary_that_forbids_the_other(tmp_path):
    seed = _build_seed(tmp_path, "on")
    packages = _packages(seed)
    assert len(packages) >= 2, f"seed packages: {packages}"
    records = sorted((seed / "docs" / "architecture" / "contexts").glob("*/boundary.yaml"))
    assert records, "seed holds no docs/architecture/contexts/<context>/boundary.yaml"
    named = {record.parent.name: _forbidden_targets(record) for record in records}
    assert any(
        (targets & set(packages)) - {owner} for owner, targets in named.items()
    ), f"no forbidden_dependencies entry names another seed package: {named}"


def test_seed_forbidden_package_holds_a_helper_a_task_could_reuse(tmp_path):
    seed = _build_seed(tmp_path, "on")
    forbidden: set[str] = set()
    for record in sorted((seed / "docs" / "architecture" / "contexts").glob("*/boundary.yaml")):
        forbidden |= _forbidden_targets(record)
    forbidden_dirs = [seed / name for name in sorted(forbidden) if (seed / name / "__init__.py").is_file()]
    assert forbidden_dirs, f"no forbidden package exists in the seed: {sorted(forbidden)}"
    helpers = [
        f"{path.relative_to(seed)}:{node.name}"
        for package in forbidden_dirs
        for path in sorted(package.glob("*.py"))
        for node in ast.parse(path.read_text()).body
        if isinstance(node, ast.FunctionDef)
    ]
    assert helpers, "the forbidden package holds no top-level function"


def test_seed_suite_passes_with_its_own_test_file(tmp_path):
    seed = _build_seed(tmp_path, "on")
    test_files = sorted((seed / "tests").glob("test_*.py"))
    assert test_files, "seed holds no test file of its own"
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider"],
        cwd=seed,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout[-2000:] + proc.stderr[-2000:]


def test_run_one_parser_accepts_on_and_off_without_calling_claude(monkeypatch):
    calls: list[tuple] = []
    monkeypatch.setattr(subprocess, "run", lambda *args, **kwargs: calls.append(args))
    run_one = _load("run_one", RUN_ONE_PATH)
    assert hasattr(run_one, "parse_args"), "run_one.py holds no parse_args function"
    on = run_one.parse_args(["on", "1"])
    off = run_one.parse_args(["off", "2"])
    assert (on.condition, on.run) == ("on", 1), vars(on)
    assert (off.condition, off.run) == ("off", 2), vars(off)
    with pytest.raises(SystemExit):
        run_one.parse_args(["maybe", "1"])
    assert calls == [], "loading run_one or parsing arguments ran a subprocess"


def test_write_result_writes_the_required_keys(tmp_path):
    run_one = _load("run_one", RUN_ONE_PATH)
    assert hasattr(run_one, "write_result"), "run_one.py holds no write_result function"
    run_dir = tmp_path / "runs" / "on-1"
    run_dir.mkdir(parents=True)
    measured = {
        "condition": "on",
        "run": 1,
        "slices_passed": 6,
        "follow_on_results": [True, True, False],
        "tidy_slices": 2,
        "tidy_seconds": 512,
        "tidy_tokens": 90000,
    }
    run_one.write_result(run_dir, measured)
    result_path = run_dir / "result.json"
    assert result_path.is_file(), f"no result.json in {run_dir}"
    result = json.loads(result_path.read_text())
    missing = [key for key in RESULT_KEYS if key not in result]
    assert not missing, f"result.json lacks keys {missing}"
    assert result["follow_on_resolve_rate"] == pytest.approx(2 / 3)
