"""Slice 2: every renamed module moves to its result-named path.

GREEN moves this file to ``tests/cli/test_python_layout.py``. The test has no
imports from the existing test helpers so it collects at either location.
"""
from __future__ import annotations

import ast
import importlib
import importlib.util
import re
import subprocess
import sys
from pathlib import Path

import pytest


def _priority_dev() -> Path:
    for parent in Path(__file__).resolve().parents:
        if (parent / "src" / "priority").is_dir() and (parent / "pyproject.toml").is_file():
            return parent
    raise AssertionError("could not find the priority-dev project root")


PRIORITY_DEV = _priority_dev()
SOURCE = PRIORITY_DEV / "src" / "priority"

# The complete old -> new source map from 03-program-design.md. Keep the paths
# relative to src/priority so the move itself stays readable here.
RENAME_MAP = {
    "config.py": "model_settings.py",
    "run_folder.py": "call_log_folder.py",
    "digest_store.py": "reading/digest_store.py",
    "brief/models.py": "brief/stop_brief.py",
    "brief/shrink.py": "brief/fit_budget.py",
    "brief/questions.py": "brief/open_questions.py",
    "interpreter/signatures.py": "interpreter/propose_stop.py",
    "interpreter/module.py": "interpreter/interpret_stop.py",
    "interpreter/shrink.py": "interpreter/shrink_item.py",
    "interpreter/models.py": "interpreter/steps.py",
    "interpreter/calls.py": "interpreter/call_log.py",
    "optimise.py": "optimiser/compile_program.py",
    "optimise_report.py": "optimiser/compare_report.py",
    "gepa_log.py": "optimiser/gepa_evidence.py",
    "gepa_proposer.py": "optimiser/gepa_proposer.py",
    "proposer_reference.py": "optimiser/proposer_reference.py",
    "structure_diff.py": "optimiser/payload_diff.py",
    "trainset.py": "optimiser/train_set.py",
    "valset.py": "optimiser/val_set.py",
    "valset_mix.py": "optimiser/set_mix.py",
    "evaluation/runner.py": "evaluation/score_split.py",
    "evaluation/judge.py": "evaluation/judge/grade_payload.py",
    "evaluation/judge_check.py": "evaluation/judge/agreement_bar.py",
    "evaluation/judge_check_store.py": "evaluation/judge/agreement_checkpoint.py",
    "evaluation/judge_probe.py": "evaluation/judge/probe_copies.py",
    "replay/runner.py": "replay/replay_folder.py",
}
OLD_MODULES = {"priority." + old.removesuffix(".py").replace("/", ".") for old in RENAME_MAP}

# Recorded before the move, after adding this slice's 29 tests. The 911 tests
# collected after slice 1 plus these 29 make 940. Slice 5 adds 101 tests under
# tests/transcripts/ and tests/brief/, so the count is 1041. Slice 6 adds 58
# tests under tests/transcripts/, tests/brief/, and tests/reading/, so the count is 1099. The slice 6 retry adds
# 5 tests that compare the brief with and without the `priority_read` trace, so the count is 1104.
PRE_MOVE_TEST_COUNT = 1104


def _module_name(path: str) -> str:
    return "priority." + path.removesuffix(".py").replace("/", ".")


@pytest.mark.parametrize(("old_path", "new_path"), RENAME_MAP.items())
def test_renamed_module_exists_and_imports(old_path: str, new_path: str):
    new_file = SOURCE / new_path
    assert new_file.is_file(), f"{old_path} was not moved to {new_path}"

    module_name = _module_name(new_path)
    try:
        spec = importlib.util.find_spec(module_name)
    except (ImportError, ModuleNotFoundError) as exc:
        raise AssertionError(f"cannot find {module_name}: {exc}") from exc
    assert spec is not None, f"the module {module_name} does not exist"
    try:
        importlib.import_module(module_name)
    except Exception as exc:  # an import fault is a failed contract assertion, not a collection error
        raise AssertionError(f"importing {module_name} failed: {type(exc).__name__}: {exc}") from exc

    old_file = SOURCE / old_path
    assert not old_file.exists(), f"the old module still exists beside its replacement: {old_file}"


def _imported_names(tree: ast.AST, path: Path) -> list[str]:
    names: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            if node.level:
                parts = ["priority", *path.relative_to(SOURCE).parent.parts]
                parts = parts[: len(parts) - node.level + 1]
                module = ".".join([*parts, module]).rstrip(".")
            if module:
                names.append(module)
            names.extend(f"{module}.{alias.name}" if module else alias.name
                         for alias in node.names if alias.name != "*")
    return names


def test_no_source_module_imports_an_old_path():
    offenders: list[str] = []
    for path in sorted(SOURCE.rglob("*.py")):
        tree = ast.parse(path.read_text(), filename=str(path))
        for imported in _imported_names(tree, path):
            if imported in OLD_MODULES:
                offenders.append(f"{path.relative_to(PRIORITY_DEV)}: {imported}")
    assert not offenders, "old module imports remain:\n" + "\n".join(offenders)


def test_move_preserves_the_collected_test_count():
    assert (PRIORITY_DEV / "tests" / "support").is_dir(), "test helpers have not moved to tests/support"
    result = subprocess.run(
        [sys.executable, "-m", "pytest", "tests", "-q", "--co", "-q"],
        cwd=PRIORITY_DEV,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert result.returncode == 0, f"test collection failed:\n{result.stdout}\n{result.stderr}"
    counts = [int(match.group(1)) for line in result.stdout.splitlines()
              if (match := re.fullmatch(r"tests/.*:\s*(\d+)", line))]
    assert sum(counts) == PRE_MOVE_TEST_COUNT, (
        f"collected {sum(counts)} tests; the pre-move count was {PRE_MOVE_TEST_COUNT}"
    )
