"""Tests for slice 7 of structure-tidy-step (E1): the typed rule line of a boundary message.

A GREEN write that gives a boundary-edge finding gets a coach message with one line of
fixed fields, beside the prose. The fields come from the matched boundary.yaml rule:
context, kind, target, and why. The line form is:

    Rule: context=<c>; kind=<k>; target=<t>; why=<w>

The kind is allowed_dependencies when the allowed list misses the target, and
forbidden_dependencies when a forbidden glob matches the reference. Each test builds a
synthetic git repo in tmp_path, runs structure_runner.run, and parses the line as data.
A crowded-folder message carries no rule line.

Run with: uv run pytest tests/test_structure_runner_rule_line.py -q
"""
from __future__ import annotations

import importlib.util
import json
import re
import subprocess
from pathlib import Path
from types import ModuleType

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
RUNNER_PATH = REPO_ROOT / "plugins" / "implement" / "scripts" / "structure_runner.py"
SIGNALS_PATH = REPO_ROOT / "shared" / "structure_signals.py"
MESSAGES_PATH = REPO_ROOT / "shared" / "structure-messages.json"
COMMIT_OPTIONS = ("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false")
RULE_LINE = re.compile(
    r"^Rule: context=(?P<context>[^;\n]*); kind=(?P<kind>[^;\n]*); "
    r"target=(?P<target>[^;\n]*); why=(?P<why>.*)$",
    re.MULTILINE,
)
SHIPPING_RECORD = "id: shipping\npath: shipping\nallowed_dependencies:\n  - billing\n"
FORBIDDEN_FIELDS = {
    "context": "orders",
    "kind": "forbidden_dependencies",
    "target": "shipping/*.py",
    "why": "orders reads shipping only through its labels API",
}
ALLOWED_FIELDS = {
    "context": "orders",
    "kind": "allowed_dependencies",
    "target": "shipping",
    "why": "",
}


# ---------------------------------------------------------------------------
# Loading and the parsed rule line
# ---------------------------------------------------------------------------


def _load(name: str, path: Path) -> ModuleType:
    """Load a module from its file. Fail with an assertion when the file is missing."""
    assert path.exists(), f"missing {path}"
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture()
def runner() -> ModuleType:
    return _load("structure_runner", RUNNER_PATH)


@pytest.fixture(scope="module")
def signals() -> ModuleType:
    return _load("structure_signals", SIGNALS_PATH)


def _rule_lines(text: str) -> list[dict[str, str]]:
    """Return the fields of each rule line in the text."""
    return [match.groupdict() for match in RULE_LINE.finditer(text)]


def _only_rule(text: str) -> dict[str, str]:
    """Return the fields of the one rule line. Fail with an assertion when there is not one."""
    lines = _rule_lines(text)
    assert len(lines) == 1, f"expected one rule line, got {len(lines)} in {text!r}"
    return lines[0]


# ---------------------------------------------------------------------------
# Synthetic repos
# ---------------------------------------------------------------------------


def _git(repo: Path, *args: str) -> None:
    subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True)


def _write(repo: Path, rel: str, text: str = "X = 1\n") -> Path:
    """Write one file under repo. A file written after the first commit is a new file."""
    target = repo / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text)
    return target


def _committed_repo(parent: Path, files: dict[str, str]) -> Path:
    """Return a repo on main whose first commit holds each file with its text."""
    repo = (parent / "repo").resolve()
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "symbolic-ref", "HEAD", "refs/heads/main")
    for rel, text in files.items():
        _write(repo, rel, text)
    _git(repo, "add", "-A")
    _git(repo, *COMMIT_OPTIONS, "commit", "-q", "-m", "base")
    return repo


def _forbidden_case(parent: Path) -> tuple[Path, Path]:
    """Orders may name shipping, and a forbidden glob bars shipping paths from orders."""
    orders = (
        "id: orders\npath: orders\nallowed_dependencies:\n  - shipping\n"
        "forbidden_dependencies:\n"
        "  - target: \"shipping/*.py\"\n"
        "    why: \"orders reads shipping only through its labels API\"\n"
    )
    repo = _committed_repo(parent, {
        "docs/architecture/contexts/orders/boundary.yaml": orders,
        "docs/architecture/contexts/shipping/boundary.yaml": SHIPPING_RECORD,
        "shipping/labels.py": "LABELS = 1\n",
        "orders/keep.py": "KEEP = 1\n",
    })
    return repo, _write(repo, "orders/checkout.py", "from shipping.labels import make\n")


def _allowed_case(parent: Path) -> tuple[Path, Path]:
    """Orders may name billing only. The new orders file imports shipping, which the list misses."""
    orders = "id: orders\npath: orders\nallowed_dependencies:\n  - billing\n"
    repo = _committed_repo(parent, {
        "docs/architecture/contexts/orders/boundary.yaml": orders,
        "docs/architecture/contexts/shipping/boundary.yaml": SHIPPING_RECORD,
        "shipping/labels.py": "LABELS = 1\n",
        "orders/keep.py": "KEEP = 1\n",
    })
    return repo, _write(repo, "orders/checkout.py", "from shipping.labels import make\n")


def _crowded_case(parent: Path) -> tuple[Path, Path]:
    """Twenty committed files in src/pkg. Twenty is the default folder limit."""
    files = {f"src/pkg/mod_{index:02d}.py": "X = 1\n" for index in range(20)}
    repo = _committed_repo(parent, files)
    return repo, _write(repo, "src/pkg/new_module.py")


def _boundary_findings(signals: ModuleType, repo: Path, new: Path) -> list:
    """Return the boundary-edge findings that the script gives for one written file."""
    found = signals.signals_for(str(new), repo, signals.Config()).findings
    return [item for item in found if item.signal == "boundary-edge"]


def _assert_prose(text: str, findings: list) -> None:
    """Assert that the prose of each boundary finding stays in the message."""
    assert findings, "the write gave no boundary-edge finding"
    template = json.loads(MESSAGES_PATH.read_text(encoding="utf-8"))["boundary-edge"]
    for finding in findings:
        body = template.format(**finding.facts, path=finding.path, folder=finding.folder)
        assert body in text, f"the prose of the boundary message is missing: {body!r}"


# ---------------------------------------------------------------------------
# The rule line of a boundary message
# ---------------------------------------------------------------------------


def test_forbidden_match_gives_a_rule_line_with_its_four_fields(runner, signals, tmp_path):
    repo, new = _forbidden_case(tmp_path)
    findings = _boundary_findings(signals, repo, new)
    assert findings and findings[0].facts["kind"] == "forbidden-glob", (
        "the write must match a forbidden glob"
    )
    code, text = runner.run(str(new), None)
    assert code == 1, f"expected a message for the boundary edge, got code {code}"
    _assert_prose(text, findings)
    assert _only_rule(text) == FORBIDDEN_FIELDS


def test_allowed_miss_gives_a_rule_line_with_an_empty_why(runner, signals, tmp_path):
    repo, new = _allowed_case(tmp_path)
    findings = _boundary_findings(signals, repo, new)
    assert findings and findings[0].facts["kind"] == "outside-allowed", (
        "the write must miss the allowed list"
    )
    code, text = runner.run(str(new), None)
    assert code == 1, f"expected a message for the boundary edge, got code {code}"
    _assert_prose(text, findings)
    assert _only_rule(text) == ALLOWED_FIELDS


def test_crowded_folder_message_has_no_rule_line(runner, tmp_path):
    _, new = _crowded_case(tmp_path)
    code, text = runner.run(str(new), None)
    assert code == 1, f"expected a crowded-folder message, got code {code}"
    assert _rule_lines(text) == [], f"a crowded-folder message must carry no rule line: {text!r}"
