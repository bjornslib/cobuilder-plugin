# Final Deliverable Audit: `openrig-borrowings`

- **Worktree:** `/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/openrig-borrowings`
- **Branch / HEAD audited:** `design/openrig-borrowings` @ `2d2e18b1`
- **Audited on:** 2027-01-01

## 1. Slice and Rubric Alignment (35 Slices)

All 35 slices align across `docs/plans/openrig-borrowings/00-status.md`, `04-slices.md`, `.cobuilder/rubrics/openrig-borrowings/manifest.yaml`, and `slice-1.md` through `slice-35.md`.

| Status | Count | Slices |
|---|---|---|
| Closed (`>= 0.90`) | 31 | 1–6, 8–15, 17–26, 28–31, 33–35 |
| Closed (engineer-accepted `< 0.90` on 2026-12-31) | 2 | 27 (`0.88`, attempt 4), 32 (`0.83`, attempt 1) |
| Open (`pending`) | 2 | 7 (E1 — Telegram `/allow`), 16 (E3 — studio stop/start) |

### Metadata and Evidence Findings
- **Slice 28 metadata mismatch:** `00-status.md` and `04-slices.md` list `score: 1 on attempt 1`, whereas `recheck/` and local `evidence/` contain failing `slice-28-attempt-1.md` (`0.70`) and `slice-28-attempt-2.md` (`0.10`), and `HANDOVER-2026-12-30.md` confirms it passed on attempt 3+.
- **Local evidence coverage (`.cobuilder/rubrics/openrig-borrowings/evidence/`, gitignored):**
  - 15 slices have passing final attempt files locally (`1, 2, 3, 5, 6, 8, 9, 10, 11, 12, 13, 15, 30, 34, 35`).
  - 18 closed slices lack local final/accepted attempt files (`4, 14, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33`), because WSL2 build evidence is gitignored.
  - 2 slices remain open (`7`, `16`).
- **Live records (`docs/plans/openrig-borrowings/live/`, 19 files):**
  - Secret-pattern scan: **0 leaks**.
  - All 10 cited commits are verified ancestors of `HEAD` (`2d2e18b1`).
  - Incomplete live records: `live/slice-7-record.md` (Web passed; **real Telegram `/allow <code>` open**), `live/slice-16-record.md` (WSL2 host restart passed; **studio stop/start open**), `live/slice-26-record.md` (`done` / `lost link` / summary skipped on WSL2 due to missing GEPA program file).

## 2. Product Deliverables and Boundary Record

- **UI screens (`01-product.md`):** All 5 tabs (`Work`, `Conversations`, `Board`, `Day report`, `Settings`), grant item, closed items list, own-session view, and team-file dialog are present in `priority-dev/hosts/durable/engineer_channels/web_page/index.html`.
- **Success metrics:**
  1. Orchestrator reaches leads without press (19/20 blind): **PASS** (`20/20`).
  2. Secret/repo only from starting message, press, or CLI: **OPEN** (pending Slice 7 Telegram `/allow`).
  3. No lead reads file another can change in shared place: **PASS** (Slices 8–11, 35).
  4. Restart / studio stop keeps session and model: **OPEN** (pending Slice 16 studio stop/start).
  5. Every closed question shows one reason: **CLOSED** (Slice 21).
- **Boundary drift (`docs/architecture/contexts/cobuilder-priority/boundary.yaml`):**
  - `verified_at` is `b26f0c3a79423d11f55d5796db44cbbd7207cfb7` (231 commits behind `HEAD`).
  - 22 runtime modules under `priority-dev/hosts/durable/` lack entries (including `provider_recovery/`, `coding_harness/`, `lead_threads/`, `team_lead_machine/`, `stop_delivery/` helpers).
  - 13 existing modules have undeclared outbound imports.
  - `durable_board_wake` still states `"at most 50 inputs a day"` (cap removed in Slices 2/4), and `board_wake/load_many.ts` edges are missing.

## 3. Operational, Code, and Security Items

- **Resolved:** `fd` and `rg` template fetch is implemented in `priority-dev/tools/machines/lightning_studio/on_start.sh:34-47`.
- **Open items:**
  1. **Tracker sync drift (P0):** `.cobuilder-architect/self/data/index.json` shows only 12 slices completed vs 33 in `00-status.md`. Sync the Mac tracker to `00-status.md` before running `regenerate-status-files` or `build_index.py`.
  2. **Slice 7 (P0):** Engineer sends `/allow <code>` on real Telegram, record in `live/slice-7-record.md`, then validate and close.
  3. **Slice 16 (P0):** Run real studio (`agencheck-voice`) stop and start test, update `live/slice-16-record.md`, then validate and close.
  4. **Final live E2E + full studio test suite (P1):** Requires OpenRouter credit top-up (currently $225.14 / $225) and studio access (`pi-subagents` 0.27.0 and `lsof` currently missing on studio; broken `team-lead-e6db28c3` prefix).
  5. **Security hygiene (P1):** Ensure GitHub token file mode is `600` (was `744`) and rotate before **2027-01-17**.
  6. **Minor code follow-ups noted in handover (P2):** `host_config/yaml_edits.ts:35-48` (`expandMerges` comments), `repo_workspace/repo_goal.ts:21-27` (`reposNamed` punctuation), `stop_delivery/rpc_team_lead_route.ts:251-271` (`restart` exit signal when `launch()` throws).
