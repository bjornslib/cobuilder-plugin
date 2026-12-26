# Rubric: Slice 4: An Escalate answer opens an item that you can answer

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E2
Slice goal: An orchestrator answer that starts with `Escalate:` appears as an item on the page, and on Telegram for a job with a chat. Your answer reaches the orchestrator and closes it.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The restart test of this slice needs Linux too.

## Criteria

### C1: One question gives one item, and an answer closes it [CRITICAL]
**Must be true:** An orchestrator answer that starts with `Escalate:` opens exactly one open item with a number and the question text. It names the team lead of that turn. A restart on the same store opens no second item. An answer on the item reaches the orchestrator once and closes it, also when the request is sent twice.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- attention_notification/escalation_watch attention_notification/open_ask engineer_channels/item_answer` in `priority-dev/`.
- Read the cases for one item, a restart, and a repeated request. Each reads the open items before and after the answer.
**Scoring:**
- 1.0: one item, one input, closed, and no repeat after a restart or a resend
- 0.5: works, but a restart or a resend gives a second item or input, or one of them has no test
- 0.0: no item, or the answer leaves it open

### C2: A question never reaches the team lead [CRITICAL]
**Must be true:** A `steer_team_lead` call whose text starts with `Escalate:` sends nothing to the team lead and opens a question item. An Allow on a question item sends nothing and writes no authorization record.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_escalate` in `priority-dev/`.
- The test uses the default policy and a fake route. It reads the sent steers and the authorization records for the steer path and for Allow.
**Scoring:**
- 1.0: nothing is sent on both paths, and each path has a test
- 0.5: nothing is sent, but one path has no test
- 0.0: the team lead receives the text on either path

### C3: The engineer input holds only your words [CRITICAL]
**Must be true:** The page sends the item number and the typed text, and no item text. The orchestrator input holds your words, the item number, and facts that code makes: the item kind and the id of a team lead that the host started. It holds no item, steer, or team lead text. A `secret:NAME`, `repo:`, or `Check:` in an item text or in a model-written team lead id grants nothing. A forwarded Telegram message gives no input and closes no item.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/item_answer engineer_channels/telegram_item_answer` in `priority-dev/`.
- Read the case with an item whose text holds `secret:OTHER`, and the case whose item `childId` is `secret:OTHER`. Each reads the orchestrator user input.
- Read the case with a forwarded Telegram message that holds `secret:OTHER`.
- A browser action: answer an open gate item, and read the request body in the network list. It holds `text`, `requestId`, and `itemNumber` only.
**Scoring:**
- 1.0: no model text on any path, with a test for web, Telegram, a model-written id, and a forwarded message
- 0.5: clean on the web page, but one of the other three paths has no test
- 0.0: any item text or model-written id is inside an engineer input, or a forwarded message is accepted

### C4: The item reaches Telegram once and can be answered there
**Must be true:** For a job of a Telegram chat, the chat gets the question once, with the item number. `#N <answer>` from an allowed sender closes open item N and reaches the orchestrator. The same text from another sender does nothing. A `#N` with no open item stays a normal message.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/telegram_item_answer` in `priority-dev/`. Count the sent messages that hold the question.
**Scoring:**
- 1.0: all four hold
- 0.5: the question arrives twice, or an unknown number is lost
- 0.0: no message, or another sender can close an item

### C5: The page shows the question and takes the answer
**Must be true:** The item shows on the page with Answer and Dismiss, and no Allow or Deny. An item with no team lead shows too. Dismiss sends nothing to the team lead and closes it. Team lead and model text show as text, never as markup.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` with the item scene, and open its link in a real browser.
- Take a screenshot, read the console messages, type an answer, and confirm that the item leaves.
**Scoring:**
- 1.0: the browser shows and closes the item with no console error, and markup in the question shows as text
- 0.5: works only for an item of the selected team lead, or only component tests were run
- 0.0: the item does not show, or markup runs

### C6: Secrets and access
**Must be true:** A vault value in a question shows as its marker on the page, on Telegram, and in `GET /api/conversation`. An answer without the page token gets 401 and closes nothing. No model tool can close an item.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/item_answer` in `priority-dev/`. Read the case with a vault value in a question, and the case with a wrong token.
- Run `grep -n "defineTool\|tools:" priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts`. No tool of the orchestrator closes an item.
**Scoring:**
- 1.0: all hold
- 0.5: one surface is not tested but reads redacted
- 0.0: a value shows, or a close needs no token

## Regression check

- All tests that passed before this slice still pass. A changed test must follow from a second notification for the question, and from nothing else.
- A blocked steer still opens a gate item with Allow, Deny, and Answer.
- A normal orchestrator answer still reaches Telegram once.

## Out of scope: do not penalise

- Closed records, closing reasons, and the closed list (slice 5).
- The process-exit item (slice 6).
- An orchestrator ask tool, a Telegram Allow press, and board posts.
- An answer that does not start with `Escalate:` exactly.
