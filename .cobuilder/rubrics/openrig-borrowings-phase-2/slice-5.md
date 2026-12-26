# Rubric: Slice 5: Every item closes with one reason and keeps a record

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E2
Slice goal: You see each closed item with its reason, time, and answer. A repeat of the same ask opens a new item.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use fake ports.

## Criteria

### C1: Each close gives one record with the right reason [CRITICAL]
**Must be true:** Every close keeps a record with the item, one reason, the time, who closed it, and your answer text. Allow gives `allowed`. Deny or Dismiss gives `denied`. An answer gives `answered`. A Deny of a gate item with an older Reading gives `overtaken`. A later steer of the orchestrator to that team lead closes its open gate items as `overtaken`.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- attention_notification/closed_item attention_notification/later_facts` in `priority-dev/`. Read one case for each path, and the listed closed records.
**Scoring:**
- 1.0: each path gives one record with the stated reason
- 0.5: a path keeps no record, or a reason is wrong on one path
- 0.0: items close with no record

### C2: One item closes once [CRITICAL]
**Must be true:** Two presses, or a press and an answer, at the same time give one record, one reason, and at most one steer.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- attention_notification/closed_item` in `priority-dev/`. Read the case that starts Allow and Deny together with a slow fake route.
**Scoring:**
- 1.0: one record, and the send matches the reason
- 0.5: one record, but the steer went while the reason says `denied`, or no test
- 0.0: two records, or two sends

### C3: Records stay after a restart, and a repeat is a new item
**Must be true:** After a host restart, the closed records are still listed. The same blocked steer or question after a close opens a new item with a new number. The old record stays unchanged.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- attention_notification/closed_item` in `priority-dev/`. Read the restart case and the repeat case.
**Scoring:**
- 1.0: both hold
- 0.5: one of them holds
- 0.0: records are lost or overwritten

### C4: A fact does not hide a question
**Must be true:** A new stop of a team lead alone closes no gate item and no question. A stale Allow keeps the item open. A question stays open until you answer or dismiss it.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/engineer_press attention_notification/later_facts` in `priority-dev/`.
- Read the stale Allow case, unchanged, and the case that sends a steer to a team lead with an open question.
**Scoring:**
- 1.0: all hold
- 0.5: one of them has no test but holds
- 0.0: an item disappears with no engineer action and no sent steer

### C5: The page shows the closed items
**Must be true:** `GET /api/items/closed` needs the page token and lists records newest first. The page shows each closed item with its reason, time, and answer. An empty list says so.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_gateway_closed` in `priority-dev/`. Read the case with no token.
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` with the item scene. Close one item by each control, take a screenshot, and read the console messages.
**Scoring:**
- 1.0: the browser shows all three fields with no console error, and no token gives 401
- 0.5: a field is missing, the list needs a reload, or only component tests were run
- 0.0: no list, or the route answers without a token

### C6: Records are safe to show
**Must be true:** A vault value in an item text or an answer shows as its marker. Only the host code writes a record. No tool of a model or a team lead writes or deletes one, and no model text picks a reason. Record text shows as text on the page.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- attention_notification/closed_item` in `priority-dev/`. Read the case with a redactor marker value in a steer and in an answer.
- Run `grep -rn "closeItem(" priority-dev/hosts/durable --include=*.ts`. Each call passes a reason from code, and no call comes from a model tool.
**Scoring:**
- 1.0: all hold
- 0.5: holds, but redaction of closed records has no test
- 0.0: a value shows, or a model can set a reason

## Regression check

- All tests that passed before this slice still pass.
- The waiting-work report lists only open items.

## Out of scope: do not penalise

- The reasons `withdrawn` and `team lead ended`, and the process-exit item (slice 6).
- The day report (slice 7).
- The silent stop item (slice 13), which a new stop closes.
- Editing or deleting a closed record, search, and pages of the list.
