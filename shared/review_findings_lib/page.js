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

function writeMark(row, mark) {
  // The node test DOM gives rows no setAttribute; the page script tolerates it.
  if (typeof row.setAttribute === "function") {
    row.setAttribute("data-mark", mark);
  }
}

function showChip(row, mark) {
  const chip = row.querySelector(".rf-recommended");
  if (chip) {
    chip.textContent = mark;
  }
}

// The example copy and the list copy of one key share one radio group, so the browser
// holds the check in one copy only. Sync mirrors the mark of every key onto both copies.
function syncMarks(root) {
  const copies = copiesByKey(root);
  for (const key of Object.keys(copies)) {
    const group = copies[key];
    const mark = checkedMark(markedRow(group));
    for (const row of group) {
      writeMark(row, mark);
      showChip(row, mark);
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
      document.addEventListener("change", () => syncMarks(root));
    }
  });
}

if (typeof module !== "undefined") {
  module.exports = { buildMarks, copyText };
}
