# Rubric: Slice 20 — An Escalate answer opens an item that you can answer

Feature: openrig-borrowings
Epic: openrig-borrowings/E5
Slice goal: An orchestrator answer that starts with `Escalate:`, also to a blocker, appears as an item on the page, and on Telegram for a job with a chat. Your answer closes it. An open question or grant item keeps the studio awake for up to 8 hours.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Each escalation opens exactly one item [CRITICAL]
**Must be true:** An answer that starts with `Escalate:`, after spaces, opens one question item. Words before it open none. A blocker escalation names the team lead that raised the blocker. A host restart opens no second item.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- escalation_watch open_ask`
- One case kills the host after the answer and opens the store again.
**Scoring:**
- 1.0 — each case holds and is tested
- 0.5 — the restart or the blocker case is missing
- 0.0 — no item, or two items

### C2 — An escalation text never reaches a team lead [CRITICAL]
**Must be true:** A steer whose text is an escalation sends nothing and opens a question item, also with the answer switch on.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- steer_team_lead_tool escalation_watch`
**Scoring:**
- 1.0 — no line reaches the route, tested with the switch on
- 0.5 — tested with the switch off only
- 0.0 — the text is sent

### C3 — An answer grants only from his words [CRITICAL]
**Must be true:** Item text with `secret:` or `repo:` words grants nothing through an answer. A forwarded or bot `#N` answers no item. A request with no page token is refused.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- item_answer telegram_item_answer`
- One hostile item text holds a secret name. The next task with that name starts nothing.
**Scoring:**
- 1.0 — all three attacks fail, tested
- 0.5 — one has no test
- 0.0 — model text grants, or a forwarded answer counts

### C4 — His answer closes the item and arrives once
**Must be true:** A page answer with `itemNumber`, or a typed `#N` with words, closes the item. The orchestrator gets one input, also after a retry. Dismiss closes it too.
**Evidence to check:**
- Run the two answer test files.
**Scoring:**
- 1.0 — both channels and the retry hold
- 0.5 — one channel only
- 0.0 — the item stays open, or two inputs

### C5 — An open question or grant item keeps the studio awake
**Must be true:** Such an item counts as a wait for up to 8 hours from its time. After 8 hours it does not. The existing rule for each open item gives this, and it stays as it is.
**Evidence to check:**
- Run the sleep rule test with a fake clock, at 7 h 59 min and at 8 h 1 min.
**Scoring:**
- 1.0 — both times hold, for a question and for a grant item
- 0.5 — the 8 hour limit is not tested
- 0.0 — no effect, or no limit

### C6 — The page shows the question
**Must be true:** The card reads "Question", offers Answer and Dismiss, and no Allow. It shows with any team lead selected. A failed send keeps the typed text.
**Evidence to check:**
- Run `priority-dev/hosts/durable/test_support/web_page_preview.ts` with a question item. Use the ChromeDevTools MCP tools.
- Press Answer, press Escape, answer with Enter. Read the console.
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- digest_pane`.
**Scoring:**
- 1.0 — each state shows in the browser
- 0.5 — only the component test shows them
- 0.0 — the item cannot be answered

### C7 — The live run shows it
**Must be true:** A real orchestrator escalates a blocker of a real team lead. The item shows on the page and on real Telegram. A `#N` answer closes it.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-20-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-20-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows each part
- 0.5 — the page part only
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass. An old item with no `kind` still shows and presses.
- Files outside this scope stay unchanged, apart from tests and test support: `attention_notification/`, `engineer_channels/`, `telegram_delivery/`, `steer_delivery/`, the keep awake module of board slice 37, `team_lead_oversight/`.

## Out of scope — do not penalise

- The closed list and the reasons for other kinds (slice 21)
- The item for an ended team lead (slice 22) and the silent stop (slice 29)
- Item choices, and a Telegram press for a question
