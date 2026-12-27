# Rubric: Slice 1 — Only your starting message gives a name

Feature: openrig-borrowings
Epic: openrig-borrowings/E0
Slice goal: A name that your starting message lacks starts nothing, and the reply names it. A Board notice, a blocker, a tool result, a "thanks", and a forwarded or bot message give nothing. A name in your message still reaches the team lead.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. A "name" here is a `secret:NAME` or a `repo:owner/name`.

## Criteria

### C1 — A name from an earlier message gives nothing [CRITICAL]
**Must be true:** The engineer gives a secret and a repo. In a later turn that he starts, a task that names them starts no team lead. The reply names each missing name.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- engineer_grant`
- A test sends the names, then "thanks". The model then retries the refused task.
- A test asks for a second team lead after the first one stops.
**Scoring:**
- 1.0 — each case starts nothing, states each name, and has a test
- 0.5 — holds for a secret but not for a repo, or one case has no test
- 0.0 — an earlier name reaches a team lead

### C2 — Text that a model wrote grants nothing [CRITICAL]
**Must be true:** A Board notice, a blocker post, a Board post, a tool result, and a team lead stop give no name. This also holds inside a turn that the engineer started.
**Evidence to check:**
- Run the `engineer_grant` tests on the real board path. Each hostile text holds a secret and a repo.
- The scripted orchestrator copies the hostile names into the task. No team lead starts.
- If `raise_blocker` exists, one case sends the names through it.
**Scoring:**
- 1.0 — each of the five sources has a test, and each starts nothing
- 0.5 — a source has no test
- 0.0 — one source grants a name

### C3 — A forwarded or bot message is never his input [CRITICAL]
**Must be true:** A message with `forward_origin`, `forward_date`, or `via_bot` gives no name. It also cannot use a name that the engineer typed before.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- telegram_gateway telegram_channel`
- The test uses the real gateway, an allowed sender, and each of the three marks.
- Read the stored entry. It is not an engineer entry.
**Scoring:**
- 1.0 — all three marks give nothing, through the real gateway
- 0.5 — one mark has no test
- 0.0 — such a message grants a name or counts as his turn

### C4 — A name in the starting message still works
**Must be true:** A typed web message or Telegram message that names a secret and a repo starts a team lead. The team lead gets exactly those names, with no press.
**Evidence to check:**
- Run the `engineer_grant` tests. Read the names that the fake route received.
- A second team lead of the same turn also gets the names of the starting message.
**Scoring:**
- 1.0 — holds for web and Telegram, and no other name is added
- 0.5 — holds for one channel only
- 0.0 — a named job cannot start

### C5 — Each input of the turn must be his
**Must be true:** A turn with one input that is not an engineer entry gives no name. A message that he sends while the orchestrator works adds no name.
**Evidence to check:**
- Run the tests for a mixed turn and for a message in mid-run.
**Scoring:**
- 1.0 — both cases hold and are tested
- 0.5 — one case has no test
- 0.0 — a name is added

## Regression check

- All tests that passed before this slice still pass. A test that pinned the old rule now asserts a refusal.
- A task with no name still starts a team lead in a turn that the engineer did not start.
- Files outside this scope stay unchanged, apart from tests and test support: `secret_sharing/engineer_grant.ts`, `engineer_channels/telegram_channel.ts`, `engineer_channels/telegram_gateway.ts`, `team_lead_oversight/oversight_host.ts`.

## Out of scope — do not penalise

- The grant item, the press, and `/allow` (slice 2)
- The `peer-thread.json` scenario, which needs a press (slice 2)
- The repo list (slice 13) and old records (slice 6)
- A start card of a co-orchestrator (`chief-orchestrator`)
- Misuse of a name that the starting message gives (accepted risk)
