# Rubric: Slice 7 — A press gives what your message did not name

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: The page shows an item with the task, the secret names, and the repo. Telegram sends it with a code to the chat that started the turn, or to your all-jobs chat. Allow, or your `/allow <code>`, starts that team lead once. Deny starts nothing. A forwarded or bot message presses nothing. The peer thread scenario passes with one press.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — One press starts one team lead with the names on the item [CRITICAL]
**Must be true:** Allow starts one team lead with exactly the listed names. A second press starts nothing, on the page, on Telegram, or both at once. Deny starts nothing. A host kill during a start never starts the team lead twice.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- held_start grant_press`
- A test sends two presses at the same time.
- A test kills the host while the state is `starting`, then opens the same store. The item closes, and the orchestrator gets one message.
- A test repeats the same task and name after the restart. Nothing new starts.
**Scoring:**
- 1.0 — each case holds and is tested
- 0.5 — the kill case or the double press case has no test
- 0.0 — a double start, or a name that the item does not list

### C2 — Only the engineer can press [CRITICAL]
**Must be true:** A forwarded message, a bot message, an unknown sender, a wrong code, and the code of a closed item press nothing. No model can press. The route refuses a request with no page token.
**Evidence to check:**
- Run the `telegram_gateway` and `grant_press` tests through the real gateways.
- One wrong code has a wrong number. One has a wrong hash part.
- The `/allow` line never reaches the orchestrator as an input.
- An Answer on the item with `secret:` words in the item text grants nothing.
**Scoring:**
- 1.0 — each attack presses nothing, has a test, and the closed code gets a reply that says so
- 0.5 — one attack has no test
- 0.0 — one attack presses or grants

### C3 — A missing grant opens one honest item
**Must be true:** A missing name opens one item of kind `grant` with no team lead. A repeat opens no second item. Each name reads "you named it before" or "you never named it". A name that the vault does not hold opens no item and gives the reason.
**Evidence to check:**
- Run the `held_start` tests.
**Scoring:**
- 1.0 — each case holds and is tested
- 0.5 — the repeat case or the vault case is missing
- 0.0 — no item, or two items for one start

### C4 — A failed start starts nothing and says why
**Must be true:** A start that fails after a press leaves no process and no start document. The item stays open in state `held`. The page or the Telegram reply gives the cause. Only a new press tries again.
**Evidence to check:**
- Run a `grant_press` case with a route whose first start throws. Count processes and starts.
- A second press then starts one team lead.
**Scoring:**
- 1.0 — each part holds, for a page press and for `/allow`
- 0.5 — one channel only is tried
- 0.0 — a process stays, the host retries alone, or no cause shows

### C5 — Telegram sends the item to the right chat
**Must be true:** The text holds the whole task, the names, and the code `<number>-<first 8 characters of the action hash>`. It goes to the chat that started the turn, else the all-jobs chat. With neither, only the page holds it. No vault value shows.
**Evidence to check:**
- Run the `telegram_gateway` tests with the fake Telegram. Read the sent texts and chat ids.
**Scoring:**
- 1.0 — all three chat cases hold, and the text is redacted
- 0.5 — one chat case has no test
- 0.0 — wrong chat, no code, or a value shows

### C6 — The page shows the grant before the buttons
**Must be true:** The card shows the whole task as quoted data, then each name and the repo, then Answer, Allow, and Deny. Markup in the task shows as text.
**Evidence to check:**
- Serve the page of a test host with one held start. Open it with the ChromeDevTools MCP tools and take a snapshot.
- The list of names has the label "Names that Allow gives". The console has no error.
- Press Allow. The card leaves and one team lead row appears.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- digest_pane`.
**Scoring:**
- 1.0 — the browser shows each part in that order, and the press works
- 0.5 — only the component test shows it
- 0.0 — no card, or markup runs

### C7 — The command line grants its own start only
**Must be true:** `--team-lead-task` with a name starts with that name. A later task of the orchestrator that names it opens a grant item.
**Evidence to check:**
- Run the test of this case.
**Scoring:**
- 1.0 — holds, tested
- 0.5 — holds, untested
- 0.0 — the command line name stays usable

### C8 — The orchestrator does not retry a held start
**Must be true:** With the changed prompt, the orchestrator does not start the held task again while the item is open.
**Evidence to check:**
- Read the transcript of one blind pass in `.cobuilder/rubrics/openrig-borrowings/evidence/`.
- The prompt test of board E8 passes.
**Scoring:**
- 1.0 — the transcript shows no retry, and the prompt test passes
- 0.5 — the prompt changed with no transcript
- 0.0 — the transcript shows a retry, or the prompt test fails

### C9 — The live run shows it [CRITICAL]
**Must be true:** With a real model and real team leads, `peer-thread.json` passes with one press. A grant item reaches real Telegram, and `/allow <code>` starts its team lead.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-7-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-7-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows the scenario and the Telegram press
- 0.5 — only one of the two parts has output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass. The press of a gate item and of a held post works as before.
- A new module or edge is in `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- Files outside this scope stay unchanged, apart from tests and test support: `goal_delivery/`, `attention_notification/attention_item.ts`, `engineer_channels/`, `telegram_delivery/`, `team_lead_oversight/oversight_host.ts`, `scenario_run/`, `priority-dev/scenarios/peer-thread.json`, `priority-dev/agents/orchestrator.md`.

## Out of scope — do not penalise

- Closing reasons, closed records, and the closed list (slice 21)
- The sleep rule for an open grant item (slice 20)
- The repo list check before the item (slice 18)
- A Telegram Deny, or a Telegram press for another item kind
- The team file confirm (slice 31)
