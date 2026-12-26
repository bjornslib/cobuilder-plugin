# Rubric: Slice 13: A silent stop is reported once

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E5
Slice goal: A team lead idle for 30 minutes, not done and with no open item, gives you one item.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use a fake clock and fake ports.

## Criteria

### C1: A silent team lead gives one item [CRITICAL]
**Must be true:** A silent stop is a team lead idle for 30 minutes, not done, with no open item. A team lead that is stopped, lost, or unknown for that time gives one item. The item names it and the time since which it is idle. The host does this with no page request. The item reaches the page and the notifier.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- attention_notification/silent_stop team_lead_oversight/oversight_host_silent_stop` in `priority-dev/`.
- Read the fake clock case at 29 and 31 minutes, and the case that shows the timer calls the report with no page request.
**Scoring:**
- 1.0: no item at 29, one at 31, by the timer
- 0.5: the item opens only when a test calls the report by hand
- 0.0: no item

### C2: Once for each stop [CRITICAL]
**Must be true:** Later timer runs and a host restart open no second item for the same stop. After the engineer closes the item, it stays closed for that stop. A new stop that goes silent gives a new item.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_silent_stop` in `priority-dev/`. Read the cases for repeat runs, a host restart, a closed item, and a second stop.
**Scoring:**
- 1.0: all four hold
- 0.5: a restart or a closed item is untested
- 0.0: the same stop gives two items

### C3: No false report
**Must be true:** No silent item comes for a team lead that works, is done with no check, or shows met. None comes with an open item, a running check, or an ended and dismissed team lead.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- attention_notification/silent_stop` in `priority-dev/`. Read one case for each of these.
**Scoring:**
- 1.0: all cases hold
- 0.5: one case is untested
- 0.0: any case gives an item

### C4: A done claim with a failed check is not done
**Must be true:** A team lead that says done, with a check that did not pass, gives one item after 30 idle minutes.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- attention_notification/silent_stop` in `priority-dev/`. Read the case for a failed check.
**Scoring:**
- 1.0: one item
- 0.0: none

### C5: Code writes the item, and facts close it
**Must be true:** The item text is built from records, with no team lead text and no model call. A new stop from the team lead closes an open silent item with the reason overtaken. The item shows Answer and Dismiss only, sends no steer, and grants nothing.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_silent_stop` in `priority-dev/`. Read the case that checks the exact item text with a team lead that printed an instruction.
- In the same file, read the closed record of the new stop case, and the sent steers of an Allow on the item.
**Scoring:**
- 1.0: all three hold
- 0.5: the item stays open after a new stop
- 0.0: team lead text is in the item, or the item sends a steer

### C6: A real browser shows the item
**Must be true:** The silent item shows on the web page with the label "Silent stop", and an answer closes it.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` with a silent team lead, and open its link in a real browser.
- Answer the item. Take a screenshot before and after. Read the console messages.
**Scoring:**
- 1.0: the item shows with its label, closes, and the count changes, with no console error
- 0.5: it shows with no label, or cannot be closed
- 0.0: it does not show

## Regression check
- All tests that passed before this slice still pass. Gate, question, and ended items behave as before.
- Changes stay in `attention_notification/`, `team_lead_oversight/`, `team_lead_state/`, `engineer_channels/`, `test_support/`, and the tests.

## Out of scope: do not penalise
- A setting for the 30 minutes.
- A team lead that stays in one run for hours.
- A silent item in the day report (slices 7 and 8).
- A steer or restart that the host sends by itself.
