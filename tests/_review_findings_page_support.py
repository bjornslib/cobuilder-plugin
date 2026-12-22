"""Shared fixtures for the page script tests (slice 5 of review-findings-feedback, epic E2).

The cases run `shared/review_findings_lib/page.js` under node. The module does not exist until
the slice is green, so every helper asserts the file is present first: the failure stays an
assertion.

`run_page` executes a node program that requires page.js as `page` and prints one JSON object.
`row` builds one row in the shape `readRows` gives (the program design): key, fileSha, mark.
`call_build_marks` calls `page.buildMarks(rows, record, recordCommit)` and returns its result.
`call_copy_text` calls `page.copyText("MARKS-TEXT", <clipboard source>, box)` with the fake box
and returns `{result, value, hidden}`. The DOM stubs of the Copy and sync flows live in
`_review_findings_dom_support.py`.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
PAGE_JS = REPO_ROOT / "shared" / "review_findings_lib" / "page.js"

COMMIT = "b" * 40
RECORD_NAME = "review-findings.json"

# A fake textarea whose hidden state lives in one property, so classList, setAttribute,
# removeAttribute, getAttribute, and the property all agree on what the script does.
MAKE_BOX = """
function makeBox() {
  const box = { value: "", hidden: true };
  box.classList = {
    contains: (name) => name === "hidden" && box.hidden,
    add: (name) => { if (name === "hidden") box.hidden = true; },
    remove: (name) => { if (name === "hidden") box.hidden = false; },
  };
  box.setAttribute = (name) => { if (name === "hidden") box.hidden = true; };
  box.removeAttribute = (name) => { if (name === "hidden") box.hidden = false; };
  box.getAttribute = (name) => (name === "hidden" && box.hidden) ? "hidden" : null;
  return box;
}
"""


def row(key: str, file_sha: str, mark: str) -> dict:
    """One row as `readRows` gives it: the review key, the file sha, and the checked mark."""
    return {"key": key, "fileSha": file_sha, "mark": mark}


def node_check() -> subprocess.CompletedProcess:
    """Run `node --check` on page.js. Assert the file exists first."""
    assert PAGE_JS.exists(), f"page.js is absent: {PAGE_JS}"
    return subprocess.run(["node", "--check", str(PAGE_JS)], capture_output=True, text=True)


def run_page(tmp_path: Path, body: str) -> dict:
    """Run `body` under node with page.js loaded as `page`. Return its JSON stdout."""
    assert PAGE_JS.exists(), f"page.js is absent: {PAGE_JS}"
    script = tmp_path / "page_probe.js"
    script.write_text(f'const page = require({json.dumps(str(PAGE_JS))});\n{body}\n', encoding="utf-8")
    proc = subprocess.run(["node", str(script)], capture_output=True, text=True)
    assert proc.returncode == 0, proc.stderr
    return json.loads(proc.stdout)


def call_build_marks(tmp_path: Path, rows: list[dict],
                     record: str = RECORD_NAME, commit: str = COMMIT) -> dict:
    """Call page.buildMarks(rows, record, commit) under node. Return the marks file object."""
    body = (
        f"const result = page.buildMarks({json.dumps(rows)}, {json.dumps(record)}, {json.dumps(commit)});\n"
        "console.log(JSON.stringify(result));"
    )
    return run_page(tmp_path, body)


def call_copy_text(tmp_path: Path, clipboard: str) -> dict:
    """Call page.copyText with the fake box and a clipboard expression. Return the result.

    `clipboard` is JS source for the second argument: an object, or `undefined`.
    """
    body = f"""(async () => {{
  {MAKE_BOX}
  const box = makeBox();
  const clipboard = {clipboard};
  const result = await page.copyText("MARKS-TEXT", clipboard, box);
  console.log(JSON.stringify({{ result, value: box.value, hidden: box.hidden }}));
}})();"""
    return run_page(tmp_path, body)