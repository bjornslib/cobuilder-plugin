"""The review key of one finding: its type, its path, and the hash of its source line."""
from __future__ import annotations

import hashlib

HASH_CHARS = 12


def line_hash(text: str) -> str:
    """Return the first 12 hex characters of the SHA-256 of the stripped line."""
    return hashlib.sha256(text.strip().encode("utf-8")).hexdigest()[:HASH_CHARS]


def habit_key(kind: str, path: str, anchor: str) -> str:
    """Return the key of a habit finding: type, path, and anchor, joined by a bar."""
    return f"{kind}|{path}|{anchor}"


def suffix_equal(keys: list[str]) -> list[str]:
    """Give each later copy of a key the suffix #2, #3, and so on.

    The keys must be in line order, so that the suffix follows the line.
    """
    seen: dict[str, int] = {}
    out: list[str] = []
    for key in keys:
        seen[key] = seen.get(key, 0) + 1
        out.append(key if seen[key] == 1 else f"{key}#{seen[key]}")
    return out


def structure_key(finding: dict) -> str:
    """Return the key that the structure record already gives the finding."""
    return finding["key"]
