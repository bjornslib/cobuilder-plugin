"""The HTML parser of the review-findings tests (epic E2 of review-findings-feedback).

ReportParser collects the marks of the render contract with html.parser, so a test checks
structure, never prose. `parse` returns one parsed report. `radio_groups` returns the radio
groups of one parsed row as (name, values, checked values).
"""
from __future__ import annotations

from html.parser import HTMLParser

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input",
        "link", "meta", "param", "source", "track", "wbr"}


class ReportParser(HTMLParser):
    """Collect the marks of the render contract from one rendered report."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, dict]] = []
        self.sections, self.rows, self.details, self.roots = [], [], [], []
        self.buttons, self.styles, self.scripts = 0, 0, 0
        self.textareas: list[dict] = []
        self.file_attrs: list[tuple[str, str, str]] = []
        self._capture: dict | None = None

    def _open(self, tag: str) -> dict | None:
        for open_tag, attrs in reversed(self.stack):
            if open_tag == tag:
                return attrs
        return None

    def _section(self) -> dict | None:
        attrs = self._open("section")
        return next((s for s in self.sections if s["attrs"] is attrs), None)

    def _row(self) -> dict | None:
        for open_tag, attrs in reversed(self.stack):
            if "data-key" in attrs:
                return next((r for r in self.rows if r["attrs"] is attrs), None)
        return None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        data = dict(attrs)
        if tag not in VOID:
            self.stack.append((tag, data))
        for name in ("src", "href"):
            if name in data:
                self.file_attrs.append((tag, name, str(data[name])))
        self._mark(tag, data)
        self._row_marks(data)
        classes = set(str(data.get("class", "")).split()) & {"rf-count", "rf-mix"}
        if classes:
            self._capture = {"kind": "count" if "rf-count" in classes else "mix", "tag": tag, "text": ""}
        if tag == "input" and data.get("type") == "radio":
            row = self._row()
            if row is not None:
                row["radios"].append({"name": data.get("name"), "value": data.get("value"),
                                      "checked": "checked" in data})

    def _mark(self, tag: str, data: dict) -> None:
        if tag == "section":
            self.sections.append({"attrs": data, "rows": []})
        elif tag == "div" and data.get("id") == "review-findings":
            self.roots.append({"attrs": data})
        elif tag == "details":
            self.details.append({"attrs": data, "section": self._section()})
        elif tag == "button":
            self.buttons += 1
        elif tag == "textarea":
            self.textareas.append(data)
        elif tag == "style":
            self.styles += 1
        elif tag == "script":
            self.scripts += 1

    def handle_data(self, data: str) -> None:
        if self._capture is not None:
            self._capture["text"] += data

    def _row_marks(self, data: dict) -> None:
        if "data-key" not in data:
            return
        section = self._section()
        row = {"attrs": data, "in_details": self._open("details") is not None,
               "section": section, "radios": []}
        self.rows.append(row)
        if section is not None:
            section["rows"].append(row)

    def handle_endtag(self, tag: str) -> None:
        if self._capture is not None and tag == self._capture["tag"]:
            header = (self._section() or {}).setdefault("header", {})
            header[self._capture["kind"]] = self._capture["text"].strip()
            self._capture = None
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                return


def parse(text: str) -> ReportParser:
    """Parse one rendered report and return the marks it collected."""
    parser = ReportParser()
    parser.feed(text)
    parser.close()
    return parser


def radio_groups(row: dict) -> list[tuple[str | None, list, list]]:
    """Return the radio groups of one row as (name, values, checked values)."""
    groups: dict[str | None, list[dict]] = {}
    for radio in row["radios"]:
        groups.setdefault(radio["name"], []).append(radio)
    return [(name, [r["value"] for r in radios], [r["value"] for r in radios if r["checked"]])
            for name, radios in groups.items()]