# Rubric: Slice 29 — A silent stop is reported once

Feature: openrig-borrowings
Epic: openrig-borrowings/E8
Slice goal: A team lead idle for 30 minutes, not done and with no open item, gives you one item. It names an open blocker thread of that team lead. A studio stop gives none.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — One item for each silent stop [CRITICAL]
**Must be true:** At 30 idle minutes, one question item with the label "Silent stop" opens. Later ticks open none. A new stop closes it as `overtaken`, and a new idle time opens one more.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- silent_stop`
- The fake clock stands at 29 minutes, 30 minutes, and hours later.
**Scoring:**
- 1.0 — each part holds and is tested
- 0.5 — the new stop case is missing
- 0.0 — no item, or a repeat

### C2 — A restart or a studio stop gives none [CRITICAL]
**Must be true:** A team lead that the host did not start in this run gives no silent item until it runs again.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- oversight_host_silent_stop`
- Open the same store again, then move the clock by some hours.
**Scoring:**
- 1.0 — no item, and one after it runs again and is idle
- 0.5 — the second part has no test
- 0.0 — a restart gives items

### C3 — The exclusions hold
**Must be true:** No item opens for a done team lead, an ended one, one with an open item, or one with a running check. The idle time starts when the turn in progress ends.
**Evidence to check:**
- Run the two silent stop test files.
**Scoring:**
- 1.0 — all five cases hold
- 0.5 — one has no test
- 0.0 — one gives an item

### C4 — The item names the open blocker thread
**Must be true:** It names the newest blocker thread of that team lead with no reply. A thread with a reply, or of another team lead, is not named.
**Evidence to check:**
- Run the blocker thread cases.
**Scoring:**
- 1.0 — all three cases hold
- 0.5 — only the simple case
- 0.0 — no thread or the wrong one

### C5 — You can answer or dismiss it
**Must be true:** The card reads "Silent stop" with the team lead, and offers Answer and Dismiss. Each closes it with its reason.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` with such an item. Use the ChromeDevTools MCP tools.
**Scoring:**
- 1.0 — label, buttons, and closed record show
- 0.5 — only the component test shows them
- 0.0 — no card

## Regression check

- All tests that passed before this slice still pass, also each question item test of slice 20.
- Files outside this scope stay unchanged, apart from tests and test support: `attention_notification/`, `team_lead_oversight/`, `team_lead_registry/`, `team_lead_board/blocker_threads.ts`, `engineer_channels/web_page/`.

## Out of scope — do not penalise

- A setting for the 30 minutes
- A steer to the silent team lead with no act of yours
- A team lead that waits on a teammate and still gets an item
