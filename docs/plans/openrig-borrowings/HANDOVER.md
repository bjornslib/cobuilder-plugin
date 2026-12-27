# Handover prompt: build `openrig-borrowings`

**PAUSED on 2026-12-27. Do not build from these plans.** They were designed on code
from `master`, not on `design/priority-dev-board`. The engineer asked for both
designs again. A new handover follows their approval.

```text
You are taking over the build of the design "openrig-borrowings" in the repository
bjornslib/cobuilder-plugin, on my machine. A cloud session planned it. Nothing is
built yet. You can test here what that session could not.

SET UP
1. git fetch origin, then check out claude/youthful-mendel-jme20n and pull.
   Use a full clone. A shallow clone reads the boundary records as stale.
2. Read CLAUDE.md and priority-dev/CLAUDE.md.
3. cd priority-dev, npm ci, npm test --workspace=priority-dev-durable-host.
   The cloud baseline on Linux was 92 files, 991 passed, 1 skipped.
4. uv run pytest tests -q. In the cloud, 8 tests failed before this work. Record
   your own baseline for both commands before you change any code.
5. Run habit-hooks --version. If it fails, tell me to run
   /cobuilder-full-lifecycle:install. Ask me before any tracker setup, because it
   adds a commit and syncs data.

READ FIRST
- docs/plans/openrig-borrowings/: 00-status.md, 04-slices.md, 03-program-design.md,
  epic-E1-design.md, restore-and-resume.md
- docs/plans/openrig-borrowings-phase-2/: 00-status.md, 01-product.md,
  04-slices.md, 03-program-design.md, interaction-design.md, mockups/
- docs/architecture/adr/ADR-0057 and ADR-0058

WHAT IS APPROVED
- Both plans are approved, every gate, on 2026-12-27. I agreed with each default
  in the phase 2 file 01-product.md. Ask again only when a build changes a
  decision.
- A second program, chief-orchestrator, is designed in
  docs/architecture/designs/chief-orchestrator/. Do not build it. The portfolio
  in docs/portfolios/priority-dev.md gives the order.

ORDER
- First plan: slices 1, 7, 2, 3, 4, 5, 6. Slices 1 and 7 close holes.
  Slice 7 closes a hole that exists in the code today.
- Then phase 2: slices 1 to 15 in table order.

METHOD
- Use /implement:start. For each slice, spawn implement:red, implement:green and
  implement:validate. Write no slice code yourself.
- The rubrics under .cobuilder/rubrics/ are hidden. RED and GREEN never read them.
  Only VALIDATE reads them.
- A slice passes at 0.90 or more. After three failed tries, tell me.
- Before a slice closes, run verify_gate.py with --slice <N> for that plan.
- Commit each passed slice and push the branch. Do not open a pull request, merge,
  or push to master or main unless I ask.
- Report after each slice, then ask before the next. If I say "keep going",
  continue to the end of the epic.

TEST ON REAL MACHINES
- The host runs here. Team leads run on the Lightning studio (ssh lightning,
  studio agencheck-voice, teamspace language-model). You may start and stop that
  studio. Stop it when live runs end.
- The model keys live only in ~/priority-dev-vision/.env on the studio. Never
  print a key, and never copy one into a file, a log, or a commit.
- macOS has no /proc and no bwrap. Run the tests that need them on the studio,
  and quote the output in the attempt file.
- Web host flags: the header of
  priority-dev/hosts/durable/engineer_channels/web_page_host.ts.
  Live scenarios: priority-dev/hosts/durable/scenario_run/run_scenarios.ts.
- Check each page change in a real browser.

CHECK THESE FIRST. NOBODY HAS RUN THEM.
- The Pi version on the studio. Restore tests used Pi 1.11.0.
- pi --list-models there, with the agent template, and get_session_stats.
- /proc, and dd with iflag=nofollow,nonblock.
- A real link drop, and a real model that reads "No result provided".
- Sub agents after a restart.
The scripts in docs/plans/openrig-borrowings/restart-tests/ repeat the restart
tests against a stub model.

WRITING
Plain English (ASD-STE100), British English. Say what you did not test. If you do
not know, say so and ask.
```
