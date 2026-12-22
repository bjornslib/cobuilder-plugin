"""The DOM stubs of the review-findings page script tests (epic E2).

The cases run `shared/review_findings_lib/page.js` under node with a fake document. The stub
rows are browser rows: they answer `getAttribute`, `setAttribute`, `querySelector`, and
`querySelectorAll` for the marks, the chip, and the radios the script reads, and a radio
resolves its row through `closest(".rf-row")`, as in the browser.

`call_copy_flow` runs the whole Copy flow under a stub DOM and a Copy click, so `readRows`
runs for real. `call_sync_flow` changes the radio of one copy and fires the change event on
it, so the mark sync runs for real, and returns each row's `{checked, chip}` state.
"""
from __future__ import annotations

import json

from _review_findings_page_support import COMMIT, MAKE_BOX, PAGE_JS, RECORD_NAME, run_page

RADIO_VALUES = ("fix", "drop", "undecided")

# The DOM stub: one fake flow that both flows start from, a Copy click, and a radio change.
_MAKE_DOM = """
function makeStubRow(spec) {
  const radios = spec.radios.map((r) => ({ name: r.name || spec.group, value: r.value, checked: !!r.checked }));
  const chip = { textContent: spec.recommended || "" };
  const attrs = { "data-key": spec.key, "data-file-sha": spec.file_sha,
                  "data-recommended": spec.recommended || "" };
  for (const radio of radios) radio.closest = (sel) => (sel === ".rf-row" ? row : null);
  const row = {
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
    setAttribute: (name, value) => { attrs[name] = String(value); },
    querySelector: (sel) => {
      if (sel === 'input[type="radio"]:checked') return radios.find((radio) => radio.checked) || null;
      if (sel === ".rf-recommended") return chip;
      const match = /^input\\[value="(.+)"\\]$/.exec(sel);
      return match ? radios.find((radio) => radio.value === match[1]) || null : null;
    },
    querySelectorAll: (sel) => (sel === 'input[type="radio"]' ? radios.slice() : []),
    closest: (sel) => (sel === ".rf-row" ? row : null),
  };
  return row;
}

function stubNavigator(written) {
  if (typeof globalThis.navigator === "undefined" || !globalThis.navigator.clipboard) {
    Object.defineProperty(globalThis, "navigator", {
      value: { clipboard: { writeText: (text) => { written.push(text); return Promise.resolve(); } } },
      configurable: true, writable: true,
    });
  }
}

function makeFlow(rowsSpec, record, recordCommit) {
  const rows = rowsSpec.map(makeStubRow);
  const box = makeBox();
  const written = [];
  const button = { handler: null, addEventListener: (type, fn) => { button.handler = fn; } };
  const handlers = {};
  const collect = (type, fn) => { (handlers[type] = handlers[type] || []).push(fn); };
  const root = {
    dataset: { record: record, recordCommit: recordCommit },
    querySelectorAll: (sel) => (sel === ".rf-row" ? rows : []),
    querySelector: (sel) => (sel === "textarea" ? box : sel === ".rf-copy" ? button : null),
    addEventListener: collect,
  };
  global.document = {
    addEventListener: collect,
    getElementById: (id) => (id === "review-findings" ? root : null),
  };
  stubNavigator(written);
  delete require.cache[require.resolve(__PAGE_JS__)];
  require(__PAGE_JS__);
  return { rows: rows, box: box, written: written, button: button, handlers: handlers };
}

function fire(handlers, type) {
  for (const fn of handlers[type] || []) fn();
}

async function runCopyFlow(rowsSpec, record, recordCommit) {
  const flow = makeFlow(rowsSpec, record, recordCommit);
  fire(flow.handlers, "DOMContentLoaded");
  flow.button.handler();
  await new Promise((resolve) => setImmediate(resolve));
  return { via: flow.written.length ? "clipboard" : "box", hidden: flow.box.hidden,
             text: flow.written.length ? flow.written[0] : flow.box.value };
}

async function runSyncFlow(rowsSpec, copy, mark, record, recordCommit) {
  const flow = makeFlow(rowsSpec, record, recordCommit);
  fire(flow.handlers, "DOMContentLoaded");
  const row = flow.rows[copy];
  const radio = row.querySelector('input[value="' + mark + '"]');
  for (const item of row.querySelectorAll('input[type="radio"]')) item.checked = item === radio;
  for (const fn of flow.handlers["change"] || []) fn({ target: radio });
  await new Promise((resolve) => setImmediate(resolve));
  return flow.rows.map((item) => {
    const checked = item.querySelector('input[type="radio"]:checked');
    const chip = item.querySelector(".rf-recommended");
    return { checked: checked ? checked.value : "", chip: chip ? chip.textContent : "" };
  });
}
"""
MAKE_DOM = _MAKE_DOM.replace("__PAGE_JS__", json.dumps(str(PAGE_JS)))


def dom_row(key: str, file_sha: str, checked: str = "") -> dict:
    """One row stub of the Copy flow, by hand: the key, the file sha, the group `mark-<key>`,
    and the three radios with `checked` checked. An empty `checked` leaves all unchecked."""
    return {"key": key, "file_sha": file_sha, "group": f"mark-{key}", "recommended": "",
            "radios": [{"value": value, "checked": value == checked} for value in RADIO_VALUES]}


def dom_row_from_parsed(row: dict) -> dict:
    """One row stub of the Copy flow from a row of the parsed report: its data-key, its
    data-file-sha, its data-recommended, and its radios exactly as the parser read them
    (name, value, checked)."""
    attrs = row["attrs"]
    return {"key": attrs["data-key"], "file_sha": attrs.get("data-file-sha", ""),
            "recommended": attrs.get("data-recommended", ""),
            "radios": [{"name": r["name"], "value": r["value"], "checked": r["checked"]}
                       for r in row["radios"]]}


def sync_row(key: str, file_sha: str, group: str, recommended: str, checked: str = "") -> dict:
    """One browser row stub of the sync flow: the key, the file sha, the name of the row's own
    radio group, the recommended mark render wrote into its chip, and the three radios with
    `checked` checked."""
    return {"key": key, "file_sha": file_sha, "group": group, "recommended": recommended,
            "radios": [{"value": value, "checked": value == checked} for value in RADIO_VALUES]}


def call_copy_flow(tmp_path, rows: list[dict], record: str = RECORD_NAME,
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


def call_sync_flow(tmp_path, rows: list[dict], copy: int, mark: str) -> list[dict]:
    """Run the sync flow under node: the stub DOM, the page wiring, a change on row `copy` to
    `mark`, and the change event on its radio. Return each row's state `{checked, chip}`."""
    body = f"""(async () => {{
  {MAKE_BOX}
  {MAKE_DOM}
  const state = await runSyncFlow({json.dumps(rows)}, {json.dumps(copy)}, {json.dumps(mark)},
                                  {json.dumps(RECORD_NAME)}, {json.dumps(COMMIT)});
  console.log(JSON.stringify(state));
}})();"""
    return run_page(tmp_path, body)