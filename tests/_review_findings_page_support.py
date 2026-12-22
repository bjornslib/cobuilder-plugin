"""Shared fixtures for the page script tests (slice 5 of review-findings-feedback, epic E2).

The cases run `shared/review_findings_lib/page.js` under node. The module does not exist until the
slice is green, so every helper asserts the file is present first: the failure stays an assertion.

`run_page` executes a node program that requires page.js as `page` and prints one JSON object.
`row` builds one row in the shape `readRows` gives (the program design): key, fileSha, mark.
`call_build_marks` calls `page.buildMarks(rows, record, recordCommit)` and returns its result.
`call_copy_text` calls `page.copyText("MARKS-TEXT", <clipboard source>, box)` with the fake box
and returns `{result, value, hidden}`.
`dom_row` and `dom_row_from_parsed` build one row stub of the Copy flow, by hand or from a row
of the parsed report. `call_copy_flow` runs the whole Copy flow under a fake document and a Copy
click, so `readRows` runs for real, and returns `{via, hidden, text}`.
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


RADIO_VALUES = ("fix", "drop", "undecided")

# The DOM stub of the Copy flow: one fake document, the row stubs, and a Copy click.
# runCopyFlow sets global.document, loads page.js fresh (so its DOMContentLoaded listener
# registers), fires the listener, clicks the Copy button, and returns the marks text.
_MAKE_DOM = """
function makeStubRow(spec) {
  const radios = spec.radios.map((r) => ({ name: r.name, value: r.value, checked: !!r.checked }));
  return {
    getAttribute: (name) => (name === "data-key" ? spec.key
      : name === "data-file-sha" ? spec.file_sha : null),
    querySelector: (sel) => (sel === 'input[type="radio"]:checked'
      ? radios.find((radio) => radio.checked) || null : null),
  };
}

async function runCopyFlow(rowsSpec, record, recordCommit) {
  const rows = rowsSpec.map(makeStubRow);
  const box = makeBox();
  const written = [];
  const button = { handler: null, addEventListener: (type, fn) => { button.handler = fn; } };
  const root = {
    dataset: { record: record, recordCommit: recordCommit },
    querySelectorAll: (sel) => (sel === ".rf-row" ? rows : []),
    querySelector: (sel) => (sel === "textarea" ? box : sel === ".rf-copy" ? button : null),
  };
  const handlers = [];
  global.document = {
    addEventListener: (type, fn) => { handlers.push(fn); },
    getElementById: (id) => (id === "review-findings" ? root : null),
  };
  if (typeof globalThis.navigator === "undefined" || !globalThis.navigator.clipboard) {
    Object.defineProperty(globalThis, "navigator", {
      value: { clipboard: { writeText: (text) => { written.push(text); return Promise.resolve(); } } },
      configurable: true, writable: true,
    });
  }
  delete require.cache[require.resolve(__PAGE_JS__)];
  require(__PAGE_JS__);
  for (const fn of handlers) { fn(); }
  button.handler();
  await new Promise((resolve) => setImmediate(resolve));
  return { via: written.length ? "clipboard" : "box", hidden: box.hidden,
             text: written.length ? written[0] : box.value };
}
"""
MAKE_DOM = _MAKE_DOM.replace("__PAGE_JS__", json.dumps(str(PAGE_JS)))


def dom_row(key: str, file_sha: str, checked: str = "") -> dict:
    """One row stub of the Copy flow, by hand: the key, the file sha, and the three radios of
    the group `mark-<key>`, with `checked` checked. An empty `checked` leaves all unchecked."""
    return {"key": key, "file_sha": file_sha,
            "radios": [{"name": f"mark-{key}", "value": value, "checked": value == checked}
                       for value in RADIO_VALUES]}


def dom_row_from_parsed(row: dict) -> dict:
    """One row stub of the Copy flow from a row of the parsed report: its data-key, its
    data-file-sha, and its radios exactly as the parser read them (name, value, checked)."""
    attrs = row["attrs"]
    return {"key": attrs["data-key"], "file_sha": attrs.get("data-file-sha", ""),
            "radios": [{"name": r["name"], "value": r["value"], "checked": r["checked"]}
                       for r in row["radios"]]}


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


def call_copy_flow(tmp_path: Path, rows: list[dict], record: str = RECORD_NAME,
                   commit: str = COMMIT) -> dict:
    """Run the whole Copy flow under node: the stub DOM, the fake document, and a Copy click.

    `rows` are the row stubs (see `dom_row` and `dom_row_from_parsed`). Return the flow result:
    `{via, hidden, text}`, where `text` is the marks file the Copy button produced.
    """
    body = f"""(async () => {{
  {MAKE_BOX}
  {MAKE_DOM}
  const out = await runCopyFlow({json.dumps(rows)}, {json.dumps(record)}, {json.dumps(commit)});
  console.log(JSON.stringify(out));
}})();"""
    return run_page(tmp_path, body)