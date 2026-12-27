"""Read the portfolio files. A portfolio file lists member programs and holds no state."""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

PORTFOLIO_DIR = Path("docs") / "architecture" / "portfolios"


class PortfolioError(ValueError):
    """A portfolio file with a bad shape. The message names the problem."""


@dataclass(frozen=True)
class Left:
    date: str
    reason: str


@dataclass(frozen=True)
class Member:
    program: str
    counts_as: str | None
    slice_branch: str | None
    left: Left | None


@dataclass(frozen=True)
class Portfolio:
    name: str
    title: str
    outcome: str
    integration_branch: str | None
    members: tuple[Member, ...]


@dataclass(frozen=True)
class PortfolioFile:
    folder: str
    portfolio: Portfolio | None
    reason: str | None


def _text(data: dict, key: str, where: str, required: bool = True) -> str | None:
    value = data.get(key)
    if isinstance(value, str) and value:
        return value
    if value is None and not required:
        return None
    raise PortfolioError(f"{where} needs {key} as a text")


def _member(data: object, index: int) -> Member:
    where = f"member {index}"
    if not isinstance(data, dict):
        raise PortfolioError(f"{where} must be an object")
    left = data.get("left")
    if left is not None:
        if not isinstance(left, dict):
            raise PortfolioError(f"{where} left must be an object")
        left = Left(date=_text(left, "date", f"{where} left"), reason=_text(left, "reason", f"{where} left"))
    return Member(
        program=_text(data, "program", where),
        counts_as=_text(data, "counts_as", where, required=False),
        slice_branch=_text(data, "slice_branch", where, required=False),
        left=left,
    )


def parse_portfolio(folder: str, data: object) -> Portfolio:
    """Return the portfolio that the data holds. Raise PortfolioError when the shape is bad."""
    if not isinstance(data, dict):
        raise PortfolioError(f"{folder}/portfolio.json must hold an object")
    where = f"{folder}/portfolio.json"
    members = data.get("members")
    if not isinstance(members, list):
        raise PortfolioError(f"{where} needs members as a list")
    name = _text(data, "name", where)
    if name != folder:
        raise PortfolioError(f"{where} has the name {name}, and the folder is {folder}")
    return Portfolio(
        name=name,
        title=_text(data, "title", where),
        outcome=_text(data, "outcome", where),
        integration_branch=_text(data, "integration_branch", where, required=False),
        members=tuple(_member(item, index) for index, item in enumerate(members)),
    )


def _read_file(path: Path) -> PortfolioFile:
    folder = path.parent.name
    try:
        return PortfolioFile(folder, parse_portfolio(folder, json.loads(path.read_text(encoding="utf-8"))), None)
    except (OSError, ValueError) as error:
        return PortfolioFile(folder, None, str(error))


def read_portfolio_files(repo: Path) -> list[PortfolioFile]:
    """One entry for each portfolio folder. A bad file gives a reason and raises nothing."""
    return [_read_file(path) for path in sorted((repo / PORTFOLIO_DIR).glob("*/portfolio.json"))]
