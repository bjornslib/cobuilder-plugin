/* The page script of the review findings blocks (slice 5 of review-findings-feedback).
   render.py inlines this file; the page loads no other file.
   Copy -> readRows(root) -> buildMarks(rows, record, recordCommit) -> copyText(text, clipboard, box). */
"use strict";

function buildMarks(rows, record, recordCommit) {
  const marks = {};
  for (const row of rows) {
    if (row.mark === "fix" || row.mark === "drop") {
      marks[row.key] = { mark: row.mark, file_sha: row.fileSha };
    }
  }
  return { schema: 1, record: record, record_commit: recordCommit, marks: marks };
}

function showInBox(text, box) {
  box.value = text;
  box.hidden = false;
  box.classList.remove("hidden");
  box.removeAttribute("hidden");
  return "box";
}

function copyText(text, clipboard, box) {
  if (clipboard) {
    return Promise.resolve(clipboard.writeText(text))
      .then(() => "clipboard", () => showInBox(text, box));
  }
  return Promise.resolve(showInBox(text, box));
}

function readRows(root) {
  const rows = [];
  const seen = {};
  for (const group of root.querySelectorAll(".rf-row")) {
    const key = group.getAttribute("data-key");
    if (!key || seen[key]) {
      continue;
    }
    seen[key] = true;
    const checked = group.querySelector('input[type="radio"]:checked');
    rows.push({
      key: key,
      fileSha: group.getAttribute("data-file-sha") || "",
      mark: checked ? checked.value : "",
    });
  }
  return rows;
}

function wireCopyButton(root) {
  const box = root.querySelector("textarea");
  root.querySelector(".rf-copy").addEventListener("click", () => {
    const record = root.dataset.record;
    const recordCommit = root.dataset.recordCommit;
    const marks = buildMarks(readRows(root), record, recordCommit);
    const text = JSON.stringify(marks, null, 2);
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    copyText(text, clipboard, box);
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    const root = document.getElementById("review-findings");
    if (root) {
      wireCopyButton(root);
    }
  });
}

if (typeof module !== "undefined") {
  module.exports = { buildMarks: buildMarks, copyText: copyText };
}