"""habit_coach.py --check finds the two silent ESLint failures.

Each test builds a real git repo and runs the real habit-hooks and ESLint, so a
change in either tool shows here.
"""
from __future__ import annotations

import io
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
NODE_MODULES = REPO_ROOT / "node_modules"
sys.path.insert(0, str(REPO_ROOT / "plugins" / "implement" / "scripts"))

import eslint_check  # noqa: E402
import habit_coach  # noqa: E402

pytestmark = pytest.mark.skipif(
    not (NODE_MODULES / "eslint").is_dir() or shutil.which("habit-sensors") is None,
    reason="needs habit-hooks and the ESLint of the root package.json",
)

TS_CONFIG = 'export default [{ files: ["**/*.ts", "**/*.tsx"] }];\n'
JS_ONLY_CONFIG = "export default [{ rules: {} }];\n"
SOURCE = "export const one = 1;\n"
HABIT_CONFIG = 'plugins = ["typescript"]\nfiles = ["**/*.ts"]\n'


def _repo(root: Path, files: dict[str, str], habit_config: str = HABIT_CONFIG) -> str:
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    (root / "node_modules").symlink_to(NODE_MODULES)
    for name, text in {".habit-hooks/config.toml": habit_config, **files}.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
    subprocess.run(["git", "-C", str(root), "add", "-A", "--", ".", ":!node_modules"], check=True)
    return str(root)


def test_a_file_outside_every_config_fails_in_a_mixed_repo(tmp_path):
    root = _repo(tmp_path, {
        "pkg/eslint.config.mjs": TS_CONFIG, "pkg/a.ts": SOURCE, "loose/b.ts": SOURCE,
    })
    reason = eslint_check.problem(root)
    assert "loose/b.ts" in reason and "pkg/a.ts" not in reason


def test_a_typescript_file_that_no_block_matches_fails(tmp_path):
    root = _repo(tmp_path, {"eslint.config.mjs": JS_ONLY_CONFIG, "a.ts": SOURCE})
    assert "a.ts" in eslint_check.problem(root)


@pytest.mark.parametrize("files", [
    {"eslint.config.mjs": TS_CONFIG, "a.ts": SOURCE},
    {"a.ts": SOURCE},
], ids=["every file configured", "no config at all"])
def test_a_consistent_repo_passes(tmp_path, files):
    assert eslint_check.problem(_repo(tmp_path, files)) is None


def test_a_file_outside_the_habit_hooks_scope_is_not_probed(tmp_path):
    root = _repo(
        tmp_path,
        {"pkg/eslint.config.mjs": TS_CONFIG, "pkg/a.ts": SOURCE, "loose/b.ts": SOURCE},
        HABIT_CONFIG.replace('["**/*.ts"]', '["**/*.ts", "!loose/**"]'),
    )
    assert eslint_check.problem(root) is None


def test_the_config_argument_of_the_eslint_sensor_is_used(tmp_path):
    root = _repo(
        tmp_path,
        {"configs/eslint.mjs": JS_ONLY_CONFIG, "a.ts": SOURCE},
        HABIT_CONFIG + '[sensors.eslint]\nargs = ["--config", "configs/eslint.mjs"]\n',
    )
    assert "a.ts" in eslint_check.problem(root)


def test_check_reports_one_failure_line(tmp_path):
    root = _repo(tmp_path, {"eslint.config.mjs": JS_ONLY_CONFIG, "a.ts": SOURCE})
    out = io.StringIO()
    assert habit_coach.check(root, runner=lambda _: (0, ""), stdout=out) == 1
    assert out.getvalue().startswith("coaching check failed: ")
    assert out.getvalue().count("\n") == 1
