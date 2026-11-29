"""The beads adapter. Reads the tracker through `bd list --json --all` and maps each row to a TrackerRecord.

Only this module, its helper modules, and bd_runner.py may call bd. The reads live here. The writes
live in beads_writes.py, and the seed in beads_seed.py. Seeding creates the records that the list
does not hold.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

from .bd_runner import BdError
from .beads_rows import (
    LIST_ARGS,
    STATUS_MAP,
    _cb_block,
    _envelope,
    _is_cb_row,
    _metadata_arg,
    row_extras,
)
from .beads_lookup import _LookupMixin
from .beads_claim_next import _ClaimNextMixin
from .beads_ready import _ReadyMixin
from .beads_seed import _SeedMixin
from .beads_pull_requests import _PullRequestMixin
from .beads_writes import _WriteMixin
from .beads_insert import _InsertMixin
from .beads_findings import _FindingsMixin
from .beads_migrate import migrate_mapping
from .beads_skip import _BeadsSkipMixin
from .beads_sync import _SyncModeMixin
from .beads_repair import _RepairMixin
from .port import AdapterError, ArgumentError
from .sync_state import SYNC_MODES, spawn_worker
from .record import Capabilities, Kind, TrackerRecord
from .regenerate import regenerate

__all__ = ["LIST_ARGS", "BeadsAdapter", "_cb_block", "_metadata_arg"]


class BeadsAdapter(_LookupMixin, _ReadyMixin, _ClaimNextMixin, _SyncModeMixin, _WriteMixin, _PullRequestMixin, _SeedMixin, _BeadsSkipMixin, _RepairMixin, _InsertMixin, _FindingsMixin):
    name = "beads"
    # A slice is ready when bd says so (beads_ready.py). The claim is atomic: bd update --claim.
    capabilities = Capabilities(native_ready=True, atomic_claim=True, rich_envelope=True, offline_read=True, insert_slice=True, findings_epic=True)

    def __init__(
        self, runner: Any, sync: str = "write", spawner: Callable[[Path], None] | None = None, repo_root: Path | None = None
    ) -> None:
        if sync not in SYNC_MODES:
            raise AdapterError(f"sync must be one of {', '.join(SYNC_MODES)}, not {sync!r}")
        self.runner = runner
        self._batching = False
        self.sync_mode = sync
        self.spawner = spawner or spawn_worker
        self.repo_root = repo_root or Path.cwd()

    def _all_rows(self) -> list[dict[str, Any]]:
        return json.loads(self.runner.run(LIST_ARGS))

    def _rows(self) -> list[dict[str, Any]]:
        # A foreign issue carries no metadata.cb block. Every read and write ignores it.
        return [row for row in self._all_rows() if _is_cb_row(row)]

    def _records(self) -> dict[str, TrackerRecord]:
        rows = self._rows()
        to_cb_id = self._cb_ids(rows)
        return {record.id: record for record in (self._record(row, to_cb_id) for row in rows)}

    @staticmethod
    def _cb_ids(rows: list[dict[str, Any]]) -> dict[str, str]:
        return {row["id"]: _cb_block(row)["id"] for row in rows}

    def _record(self, row: dict[str, Any], to_cb_id: dict[str, str]) -> TrackerRecord:
        cb = _cb_block(row)
        status = row.get("status")
        if status not in STATUS_MAP:
            raise AdapterError(f"bd issue {row['id']} has unknown status {status!r}")
        blocked_by = tuple(
            self._cb_id(to_cb_id, dep["depends_on_id"], row["id"])
            for dep in row.get("dependencies") or []
            if dep.get("type") == "blocks" and dep["depends_on_id"] in to_cb_id
        )
        parent = self._cb_id(to_cb_id, row["parent"], row["id"]) if row.get("parent") else None
        return TrackerRecord(
            id=cb["id"],
            kind=cb["kind"],
            parent=parent,
            blocked_by=blocked_by,
            lifecycle=STATUS_MAP[status],
            assignee=row.get("assignee"),
            envelope=_envelope(cb),
            external_ref=row.get("external_ref"),
            **row_extras(row, to_cb_id, cb["kind"]),
        )

    @staticmethod
    def _cb_id(to_cb_id: dict[str, str], bd_id: str, from_id: str) -> str:
        if bd_id not in to_cb_id:
            raise AdapterError(f"bd issue {from_id} refers to {bd_id}, which bd did not list")
        return to_cb_id[bd_id]

    @staticmethod
    def _find_row(rows: list[dict[str, Any]], id: str, kinds: tuple[str, ...]) -> dict[str, Any]:
        matches = [row for row in rows if _cb_block(row)["id"] == id]
        if not matches:
            raise ArgumentError(f"no record with id {id}")
        if len(matches) > 1:
            raise AdapterError(f"two bd rows hold the id {id}: {matches[0]['id']} and {matches[1]['id']}")
        row = matches[0]
        cb = _cb_block(row)
        if cb["kind"] not in kinds:
            raise ArgumentError(f"{id} is a {cb['kind']}, not one of {kinds}")
        return row

    def _after(
        self,
        rows: list[dict[str, Any]],
        row: dict[str, Any],
        block: dict[str, Any] | None = None,
        status: str | None = None,
    ) -> TrackerRecord:
        # The record that a read gives after this write. It needs no extra bd call.
        after = dict(row)
        if block is not None:
            after["metadata"] = {**(row.get("metadata") or {}), "cb": block}
        if status is not None:
            after["status"] = status
        return self._record(after, self._cb_ids(rows))

    def _update(
        self,
        row: dict[str, Any],
        status: str | None = None,
        block: dict[str, Any] | None = None,
        notes: str | None = None,
        force: bool = False,
    ) -> None:
        flags: list[str] = []
        if status is not None:
            flags += ["--status", status]
        if block is not None:
            flags += ["--metadata", _metadata_arg(block)]
        if notes is not None:
            flags += ["--append-notes", notes]
        if force:
            flags += ["--force"]
        self.runner.run(["update", row["id"], *flags])

    def _of_kind(self, kind: Kind, parent: str | None = None) -> list[TrackerRecord]:
        matches = [r for r in self._records().values() if r.kind == kind and (parent is None or r.parent == parent)]
        return sorted(matches, key=lambda record: record.id)

    def list_programs(self) -> list[TrackerRecord]:
        return self._of_kind("program")

    def list_epics(self, program: str | None = None) -> list[TrackerRecord]:
        return self._of_kind("epic", program)

    def list_slices(self, epic: str | None = None) -> list[TrackerRecord]:
        return self._of_kind("slice", epic)

    def list_pull_requests(self) -> list[TrackerRecord]:
        return self._of_kind("pr")

    def all_records(self) -> list[TrackerRecord]:
        rows = self._rows()
        to_cb_id = self._cb_ids(rows)
        return sorted((self._record(row, to_cb_id) for row in rows), key=lambda record: record.id)

    def get_slice(self, id: str) -> TrackerRecord:
        record = self._records().get(id)
        if record is None or record.kind != "slice":
            raise ArgumentError(f"no slice with id {id}")
        return record

    def sync(self) -> None:
        # Publish and pull the tracker through bd. A failed sync raises, and the message keeps bd's stderr.
        try:
            self.runner.run(["sync"])
        except BdError as error:
            if "no branches found in remote" not in error.stderr:
                raise AdapterError(f"bd sync failed: {error.stderr.strip() or error}") from error
            # The first publish to an empty remote fails the pull. Push the dolt data, then sync once more.
            self._run_or_raise(["dolt", "push"])
            self._run_or_raise(["sync"])

    def _run_or_raise(self, argv: list[str]) -> None:
        try:
            self.runner.run(argv)
        except BdError as error:
            raise AdapterError(f"bd {' '.join(argv)} failed: {error.stderr.strip() or error}") from error

    def regenerate_status_files(self, program: str, plans_dir: Path) -> list[Path]:
        return regenerate(self, program, plans_dir)

    def migrate_mapping(self, dry_run: bool = False, plans_dir: Path | None = None) -> dict[str, Any]:
        return migrate_mapping(self, dry_run=dry_run, plans_dir=plans_dir)
