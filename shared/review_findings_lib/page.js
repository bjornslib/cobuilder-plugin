/* The page script of the finding type blocks (slice 5 of review-findings-feedback).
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
  return "box";
}

async function copyText(text, clipboard, box) {
  if (!clipboard) {
    return showInBox(text, box);
  }
  try {
    await clipboard.writeText(text);
    return "clipboard";
  } catch (error) {
    return showInBox(text, box);
  }
}

function copiesByKey(root) {
  const copies = {};
  for (const row of Array.from(root.querySelectorAll(".rf-row"))) {
    const key = row.getAttribute("data-key");
    if (key) {
      (copies[key] = copies[key] || []).push(row);
    }
  }
  return copies;
}

function checkedMark(row) {
  const checked = row.querySelector('input[type="radio"]:checked');
  return checked ? checked.value : "";
}

function markedRow(group) {
  return group.find((row) => checkedMark(row)) || group[0];
}

function readRows(root) {
  const rows = [];
  const copies = copiesByKey(root);
  for (const key of Object.keys(copies)) {
    const row = markedRow(copies[key]);
    rows.push({
      key: key,
      fileSha: row.getAttribute("data-file-sha") || "",
      mark: checkedMark(row),
    });
  }
  return rows;
}

function setMark(row, mark) {
  for (const radio of row.querySelectorAll('input[type="radio"]')) {
    radio.checked = radio.value === mark;
  }
}

// Each copy of a key holds its own radio group name, so a browser check lives in one
// copy only. Sync mirrors the mark of every key onto all of its copies. A change on
// one copy shows on the other, in both directions. The chip text of the recommended
// mark stays what render wrote it.
function syncMarks(root, changed) {
  const copies = copiesByKey(root);
  const keys = changed ? [changed.getAttribute("data-key")] : Object.keys(copies);
  for (const key of keys) {
    const group = copies[key];
    if (!group) {
      continue;
    }
    const source = changed || markedRow(group);
    const mark = checkedMark(source);
    for (const row of group) {
      setMark(row, mark);
    }
  }
}

function wireCopyButton(root) {
  const box = root.querySelector("textarea");
  root.querySelector(".rf-copy").addEventListener("click", () => {
    const marks = buildMarks(readRows(root), root.dataset.record, root.dataset.recordCommit);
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
      syncMarks(root);
      document.addEventListener("change", (event) => {
        const target = event.target || {};
        syncMarks(root, target.closest ? target.closest(".rf-row") : null);
      });
    }
  });
}

if (typeof module !== "undefined") {
  module.exports = { buildMarks, copyText };
}
