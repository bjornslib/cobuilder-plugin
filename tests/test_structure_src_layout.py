"""Tests that the Python reader resolves imports from the source roots of a project.

Each case builds a repo folder in tmp_path. No case reads this repository.

Run with: uv run pytest tests/test_structure_src_layout.py -q
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "shared"))

from structure.python_refs import python_refs  # noqa: E402


def _project(tmp_path: Path, pyproject: str, with_src: bool = True) -> None:
    """Write proj/ with a pyproject, and pkg/a.py and pkg/b.py under src or under proj."""
    proj = tmp_path / "proj"
    package = proj / "src" / "pkg" if with_src else proj / "pkg"
    package.mkdir(parents=True)
    (proj / "pyproject.toml").write_text(pyproject)
    (package / "a.py").write_text("from pkg.b import x\n")
    (package / "b.py").write_text("x = 1\n")


def _targets(rel: str, tmp_path: Path) -> list[str]:
    text = (tmp_path / rel).read_text()
    return [ref.target for ref in python_refs(rel, text, tmp_path, []) if ref.kind == "import"]


def test_import_resolves_from_the_pytest_pythonpath_of_the_project(tmp_path):
    _project(tmp_path, '[tool.pytest.ini_options]\npythonpath = ["src"]\n')
    assert _targets("proj/src/pkg/a.py", tmp_path) == ["proj/src/pkg/b.py"]


def test_import_resolves_from_the_src_folder_without_a_pythonpath(tmp_path):
    _project(tmp_path, '[project]\nname = "proj"\n')
    assert _targets("proj/src/pkg/a.py", tmp_path) == ["proj/src/pkg/b.py"]


def test_import_resolves_from_a_pythonpath_entry_that_is_not_src(tmp_path):
    _project(tmp_path, '[tool.pytest.ini_options]\npythonpath = ["."]\n', with_src=False)
    assert _targets("proj/pkg/a.py", tmp_path) == ["proj/pkg/b.py"]


def test_import_stays_unresolved_when_no_project_names_the_root(tmp_path):
    _project(tmp_path, '[project]\nname = "proj"\n', with_src=False)
    assert _targets("proj/pkg/a.py", tmp_path) == []
