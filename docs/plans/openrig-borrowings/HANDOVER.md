# Handover: build `openrig-borrowings` and `chief-orchestrator`

**For `openrig-borrowings`, read `HANDOVER-2026-12-30.md` instead.**

Written on 2026-12-27, and changed on 2026-12-29 for epic E0. Paste the block into a
new session on your machine.

```text
You are taking over the build of two programs in the repository
bjornslib/cobuilder-plugin, on my machine: openrig-borrowings (31 slices) and
chief-orchestrator (26 slices). Both add to priority.dev. A cloud session designed
them and wrote the plans and rubrics. You can test here what it could not.

BEFORE YOU START
1. The plans start where the board program ends: epics E8 (slices 26 to 31) and
   E9 (slices 32 to 38) of priority-dev-board. If they are not built and merged,
   tell me and stop. Epic E0 of openrig-borrowings (slices 1 to 5) is the
   exception. It builds first. I merge design/priority-dev-board into another branch
   before that, so ask me which branch to build on.
2. Pull request 73 puts the plans and a security fix on
   design/priority-dev-board. If it is not merged, ask me. Do not merge it yourself.
   The fix is part of the work, and slice 6 of openrig-borrowings completes it.
3. git fetch origin, check out design/priority-dev-board, and pull. Use a full
   clone. Make a branch for your work.

SET UP
4. Read CLAUDE.md and priority-dev/CLAUDE.md.
5. In priority-dev, run npm ci and npm test. At the root, run
   uv run pytest tests -q. Record both results before you change code. In the
   cloud, 3 tests in probes/answer_quality and 8 Python tests failed before this
   work.
6. Run habit-hooks --version. If it fails, tell me to run
   /cobuilder-full-lifecycle:install.
7. The tracker holds openrig-borrowings. It does not hold chief-orchestrator yet. For
   that one, follow shared/tracker-backfill.md.
   Run the dry run, show me the list, and wait for my approval before the write.

READ
- docs/plans/openrig-borrowings/ and docs/plans/chief-orchestrator/
- docs/architecture/designs/openrig-borrowings/ and chief-orchestrator/
- ADR-0059 to ADR-0062, and ADR-0065

FIRST TASK
Compare the built board code with the list of board work that each plan was
waiting for. Tell me each difference. Where the board differs, change the plan and
the rubric of the slice, and say what you changed. Check two things in particular:
board slice 36 restores the packages of a restarted team lead, and board slice 38
serves the page on a Unix socket. If either is missing, tell me before slice 6.

APPROVAL
Read the gate lines in each 00-status.md. If a gate reads pending, ask me to
approve it before the first slice of that program. The gates of
openrig-borrowings have my approval of 2026-12-29.

ORDER
- openrig-borrowings first, in table order. Slices 1 to 5 come first. After slice
  3, stop and let me test. Slices 6 to 11 are security work.
- Then chief-orchestrator, in table order. Its 04-slices.md names what it needs.

DECIDED. Ask again only if a build shows that a choice cannot work.
- A new team lead gets a secret or a repo with no press only when the message
  that started the turn names it. Every other case waits for my press.
- /allow <code> on Telegram presses a grant item.
- One YAML config file holds the models, the repo list, and the limits. My hosts
  and environments share it. It holds no secret.
- Secrets are central: one vault for every orchestrator.
- Each 01-product.md lists the other decisions.

METHOD
- Use /implement:start. For each slice, spawn implement:red, implement:green, and
  implement:validate. Write no slice code yourself.
- Keep the rubrics under .cobuilder/rubrics/ hidden from RED and GREEN.
- A slice passes at 0.90 or more. After three failed tries, tell me.
- Move tracker state only with shared/tracker.py.
- Commit each passed slice and push your branch. Do not open a pull request,
  merge, or push to master or main unless I ask.
- Report after each slice. Stop and ask at the end of each epic.

LIVE RUNS
- The host and the team leads run on the Lightning studio. See
  priority-dev/CLAUDE.md. You may start and stop that studio only. Stop it when
  the live runs end.
- priority-dev/tools/machines/lightning_studio/deploy.sh replaces the host that
  runs on the studio. Ask me first, because I may be using it.
- One Telegram bot allows one reader. Before you run a host on this machine,
  follow the Start section of docs/plans/priority-dev-board/manual-tests.md.
- The model keys live only in ~/priority-dev-vision/.env on the studio. Never
  print a key, and never copy one into a file, a log, or a commit.
- Write each live run record where its rubric says.
- Check each page change in a real browser.

KNOWN RISKS
- Text that arrives during my turn can still misuse a name that my message gives.
- A misled orchestrator can reply to a team lead that holds a secret, with no
  press, while the answer switch is on.
- Telegram keeps a message for 24 hours at most.
- Several orchestrators share one studio. Nobody measured the load. Slice 5 of
  chief-orchestrator does.

WRITING
Plain English (ASD-STE100), British English. Say what you did not test. If you do
not know, say so and ask.
```
