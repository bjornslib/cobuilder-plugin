# Rubric: Slice 12 — One decide list holds every item

Feature: chief-orchestrator
Epic: chief-orchestrator/C3
Slice goal: The list shows the items of every orchestrator. Each answer reaches the one that asked. Handled shows each closed item.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Each answer reaches the one that asked, with your words only [CRITICAL]
**Must be true:** Answer, Allow, Deny, and Dismiss act on the owner of the item. The request holds the entry key and your words, and no entry text.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- engineer_press`.
- Open an item for the chief and two co-orchestrators. Answer each, and read the inputs of each conversation.
- Capture the request of the page, and send one that claims another owner.
**Scoring:**
- 1.0 — each answer reaches its owner only, and the claim has no effect
- 0.5 — presses reach owners, but free-text answers or the claim are not tested
- 0.0 — an answer reaches another orchestrator, or entry text goes back as your words

### C2 — One press counts once, and only yours [CRITICAL]
**Must be true:** `GET /api/inbox` and each answer need the page token. Two presses on one item act once. A forwarded or bot `#N` answers nothing.
**Evidence to check:**
- Read and post with no token. Press one item from two clients, and send `#N` on the fake Telegram as forwarded and as bot.
- Answer an item that closed meanwhile.
**Scoring:**
- 1.0 — no access without the token, one action, `Already done.` for the second, and nothing sent for a closed one
- 0.5 — the token and double press hold, but the Telegram cases are not tested
- 0.0 — a press acts twice, or a forwarded or tokenless request answers

### C3 — The lists hold every item in the stated order
**Must be true:** `decide` holds every open item and start card of every orchestrator: N0, N1, N2, then oldest. `handled` holds each closed item with its reason.
**Evidence to check:**
- Run `chief_inbox/` tests, with items of each kind and level.
- Read `GET /api/inbox`, and check each key form, source name, and order.
**Scoring:**
- 1.0 — nothing is missing, no open decision is in another list, and order and keys match
- 0.5 — all items show, but order, a key, or a source is wrong
- 0.0 — an item of one orchestrator is missing

### C4 — No model writes an entry
**Must be true:** Code builds each entry from records. No entry holds an option that a model wrote.
**Evidence to check:**
- Run the list tests with a scripted model that fails on any call, and put option text in a stop.
**Scoring:**
- 1.0 — the list builds with no model call and offers only the fixed actions
- 0.5 — no model call, but model text appears as an action label
- 0.0 — a model call builds an entry

### C5 — The Decide tab works as designed
**Must be true:** Five tabs show with counts, and Decide is current first. Entries name their source and show text as data.
**Evidence to check:**
- Serve the real web page from a fake host with items of three orchestrators.
- Browser check with the ChromeDevTools MCP tools: use arrow keys, Answer, Escape, Send, and a failed request, then read the console messages.
- Compare the states with `interaction-design.md`, sections 3.2 (InboxTabs, InboxEntry) and 8.
**Scoring:**
- 1.0 — tab roles, counts, `Nothing here.`, `The inbox did not load.` with Retry, focus moves, and one polite announcement all match
- 0.5 — the list works, but two or fewer states are wrong
- 0.0 — you cannot answer from the list

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `chief_inbox/`, `engineer_channels/`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The content of the Read, Working, and Reminders lists (slices 15 to 17)
- The Engineer question route to a team lead (slice 25)
- Raise and Stop on a cost item (slice 21)
