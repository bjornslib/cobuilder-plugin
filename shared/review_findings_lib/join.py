"""Key the flat findings and build the joined findings record."""
from __future__ import annotations

import datetime
import hashlib
import json
from pathlib import Path

from . import gitfiles, keys, sources

SCHEMA = 1
UNJUDGED = "unjudged"
NO_ANCHOR = "-"
SHA_CHARS = 40


def _as_line(value: object) -> int | None:
    return value if isinstance(value, int) and value >= 1 else None


def _line_of(raw: dict) -> int | None:
    return _as_line(raw.get("line"))


def _resolve(root: Path, commit: str, raw_path: str) -> tuple[str | None, str | None]:
    """Return the resolved path and its file_sha, or (None, None) when the path does not resolve."""
    if not raw_path:
        return None, None
    resolved = gitfiles.resolve_path(root, commit, raw_path)
    if resolved is None:
        return None, None
    return resolved, gitfiles.blob_sha(root, commit, resolved)


def _anchor(root: Path, commit: str, resolved: str | None, line: int | None) -> str:
    """Return the hash of the source line, or L<line> when the line does not resolve."""
    if line is None:
        return NO_ANCHOR
    text = gitfiles.source_line(root, commit, resolved, line) if resolved else None
    return keys.line_hash(text) if text is not None else f"L{line}"


def _locate_habit(root: Path, commit: str, finding: dict) -> dict:
    raw = finding["raw"]
    raw_path = raw.get("file") or ""
    line = _line_of(raw)
    resolved, sha = _resolve(root, commit, raw_path)
    path = resolved or raw_path
    anchor = _anchor(root, commit, resolved, line)
    return {"base": keys.habit_key(finding["type"], path, anchor), "path": path,
            "line": line or 0, "message": str(raw.get("message") or ""), "file_sha": sha}


def _members(root: Path, commit: str, raw: dict) -> list[dict]:
    """Return each location of a duplicated-code group with its path and blob hash, in sorted order."""
    rows = []
    for loc in raw.get("locations", []):
        raw_path = str(loc.get("key") or "")
        resolved, sha = _resolve(root, commit, raw_path)
        rows.append({"path": resolved or raw_path, "start": _as_line(loc.get("start")) or 0, "sha": sha})
    return sorted(rows, key=lambda row: (row["path"], row["start"]))


def _cluster_anchor(root: Path, commit: str, members: list[dict]) -> str:
    """Return the hash of the source lines at the start of each member, or L<start> for a line that does not resolve."""
    texts = []
    for member in members:
        text = gitfiles.source_line(root, commit, member["path"], member["start"])
        texts.append(text if text is not None else f"L{member['start']}")
    return keys.line_hash("\n".join(texts))


def _count(value: object) -> int:
    return value if isinstance(value, int) else 0


def _cluster_tie(raw: dict) -> tuple:
    """Return the tie key of a duplicated-code group: its sorted ranges, then its lines and tokens."""
    spans = sorted((str(loc.get("key") or ""), _count(loc.get("start")), _count(loc.get("end")))
                   for loc in raw.get("locations", []))
    return (tuple(spans), _count(raw.get("lines")), _count(raw.get("tokens")))


def _cluster_sha(members: list[dict]) -> str | None:
    """Return the first 40 hex of the SHA-256 of the sorted blob hashes, or None when a member does not resolve."""
    shas = [member["sha"] for member in members]
    if any(sha is None for sha in shas):
        return None
    return hashlib.sha256("\n".join(sorted(shas)).encode("utf-8")).hexdigest()[:SHA_CHARS]


def _locate_cluster(root: Path, commit: str, finding: dict) -> dict:
    """Key a duplicated-code group by its first member path, in sorted order, and its start-line hash."""
    members = _members(root, commit, finding["raw"])
    path = members[0]["path"]
    anchor = _cluster_anchor(root, commit, members)
    return {"base": keys.habit_key(finding["type"], path, anchor), "path": path,
            "line": 0, "message": str(finding["raw"].get("lines") or ""), "file_sha": _cluster_sha(members)}


def _locate_structure(root: Path, commit: str, finding: dict) -> dict:
    raw = finding["raw"]
    raw_path = raw.get("path") or ""
    resolved, sha = _resolve(root, commit, raw_path)
    return {"base": keys.structure_key(raw), "path": resolved or raw_path,
            "line": 0, "message": str(raw.get("key") or ""), "file_sha": sha}


def _order(finding: dict, located: dict) -> tuple:
    """Return the sort key of a flat finding. Ties fall to its group ranges and then to its raw JSON, never to input order."""
    tie = _cluster_tie(finding["raw"]) if finding["type"] == sources.DUPLICATED else ()
    raw_json = json.dumps(finding["raw"], sort_keys=True)
    return (finding["type"], located["path"], located["line"], located["message"], tie, raw_json)


def _locate(root: Path, commit: str, finding: dict) -> dict:
    if finding["family"] == "structure":
        located = _locate_structure(root, commit, finding)
    elif finding["type"] == sources.DUPLICATED:
        located = _locate_cluster(root, commit, finding)
    else:
        located = _locate_habit(root, commit, finding)
    located["finding"] = finding
    located["order"] = _order(finding, located)
    return located


def key_findings(root: Path, commit: str, flat: list[dict]) -> list[dict]:
    """Return each flat finding with its review key and file_sha, in a stable order."""
    located = sorted((_locate(root, commit, f) for f in flat), key=lambda row: row["order"])
    suffixed = keys.suffix_equal([row["base"] for row in located])
    return [
        {**row["finding"], "key": key, "file_sha": row["file_sha"]}
        for row, key in zip(located, suffixed)
    ]


def build_record(root: Path, habit: dict, structure: dict, names: dict[str, str]) -> dict:
    """Return the joined findings record. Each finding has the unjudged value and a null mark."""
    flat = sources.habit_findings(habit) + sources.structure_findings(structure)
    commit = structure.get("commit") or gitfiles.head_commit(root)
    findings = key_findings(root, commit, flat)
    for finding in findings:
        finding["judgment"] = {"value": UNJUDGED}
        finding["mark"] = None
    return {"schema": SCHEMA, "commit": commit, "date": datetime.date.today().isoformat(),
            "sources": names, "marks": None, "findings": findings}
