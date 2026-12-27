# Rubric: Slice 19 — You set the limits on the page

Feature: chief-orchestrator
Epic: chief-orchestrator/C6
Slice goal: The Settings tab writes both limits to the config file. A second host with a copy shows them. The host refuses a start over the number and says why.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — The host refuses a start over the number [CRITICAL]
**Must be true:** With the number from the config file, a further confirm is refused with the reason. A lower number stops no running one.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- confirm_start`.
- Set 1 in the file, confirm two cards, and repeat on Telegram and after a restart. Then lower the number under the count.
**Scoring:**
- 1.0 — each path refuses, the card stays open with the reason, and all running ones go on
- 0.5 — the page path refuses, but Telegram or restart is not tested
- 0.0 — a start passes the number, or a lower number stops a goal

### C2 — Only you change the limits [CRITICAL]
**Must be true:** `POST /api/settings` needs the page token. No orchestrator or team lead has a tool that writes the config file.
**Evidence to check:**
- Post with no token. List the tools of each role. Try a save with a stale hash and with value 0.
**Scoring:**
- 1.0 — each try leaves the file as it was, with a reason for the last two
- 0.5 — the token holds, but a bad value or stale case is not tested
- 0.0 — a model or a tokenless request changes a limit

### C3 — Each limit comes from the file, then the variable, then the default
**Must be true:** `limits.max_orchestrators` wins over `PRIORITY_MAX_ORCHESTRATORS`, else the default applies. `limits.wake_cap` is used, else 50.
**Evidence to check:**
- Run the config file tests with each source, and an unknown field under `limits`.
- Set the wake cap to 2 and send three wakes.
**Scoring:**
- 1.0 — each order holds, the unknown field is refused by name, and the third wake opens the cap item
- 0.5 — the number limit works, but the wake cap or the unknown field is not
- 0.0 — the file value is ignored

### C4 — The save keeps the file, and a copy gives a second host the same values
**Must be true:** A save keeps the comments, leaves a blank value out, and holds no secret. A second host with a copy shows the same limits.
**Evidence to check:**
- Save from the page over a file with comments, copy the file, and start a second host on a new store.
**Scoring:**
- 1.0 — comments stay, both hosts show the same values and sources
- 0.5 — the values match, but comments or the blank case fail
- 0.0 — the second host differs, or the save breaks the file

### C5 — The Settings tab shows each limit and its source
**Must be true:** The two fields show the number in use and whether it comes from the file, a variable, or the default.
**Evidence to check:**
- Serve the real web page from a fake host.
- Browser check with the ChromeDevTools MCP tools: save, save a bad value, save over a changed file, and read the console messages.
- Compare the states with `interaction-design.md`, section 3.2 (LimitFields).
**Scoring:**
- 1.0 — source, `Saving…`, `Saved.`, and both error texts match
- 0.5 — the save works, but a state or the source is wrong
- 0.0 — you cannot set a limit

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `host_config/`, `orchestrator_start/confirm_start.ts`, `board_wake/`, `engineer_channels/`, the Settings tab. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Cost targets and the Rules file (slices 20 to 23)
- The models and the repo list (openrig-borrowings slices 12 and 13)
