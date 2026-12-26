# Rubric: Slice 6: A team lead that ends asks you

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E2
Slice goal: A team lead whose process ends by itself with work open gives one item that names it.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use a fake process.

## Criteria

### C1: A lost process with work open gives one item [CRITICAL]
**Must be true:** When a team lead process ends by itself with work open, one open item names that team lead. Work is open when the newest stop is not `done`, or no stop exists. It reaches the page and the notifier once. A second signal for the same end adds nothing.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- stop_delivery/rpc_team_lead_route_exit team_lead_oversight/oversight_host_exit` in `priority-dev/`.
**Scoring:**
- 1.0: one item in both cases, with and without a stop
- 0.5: an item only after a stop, or a duplicate on a repeat
- 0.0: no item

### C2: A planned close gives no item [CRITICAL]
**Must be true:** A host stop, a restart of the Pi by the host, a refused restore, and a failed start open no process-exit item. A team lead whose newest stop says `done` gives none.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- stop_delivery/rpc_team_lead_route_exit team_lead_oversight/oversight_host_exit` in `priority-dev/`.
- Read one case for each of the five events, and the case that closes and reopens a test host.
**Scoring:**
- 1.0: none in every case, each with a test
- 0.5: none, but a case has no test
- 0.0: a planned close opens an item

### C3: The last stop is read first
**Must be true:** When a process ends just after it finishes, the host reads that stop before it decides that work is open.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- stop_delivery/rpc_team_lead_route_exit` in `priority-dev/`. Read the case that emits `agent_settled` and exits at once, with a slow stop handler.
**Scoring:**
- 1.0: the order holds, and a `done` stop gives no item
- 0.5: holds in code but has no test
- 0.0: a finished team lead gives an item

### C4: The item closes with the right reason
**Must be true:** Allow sends nothing for this item. An answer reaches the orchestrator with only your words and closes it as `answered`. A later stop from the team lead closes it as `withdrawn`. Dismiss closes it and each other open item of that team lead as `team lead ended`, and the team lead state keeps that fact after a restart.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_exit` in `priority-dev/`. Read the closed records and the team lead state of each path.
**Scoring:**
- 1.0: all paths hold
- 0.5: one path is missing or gives another reason
- 0.0: Allow sends the item text, or the item cannot close

### C5: Team lead text is data
**Must be true:** The item text and the reason hold the team lead name and no words of the team lead. No new orchestrator input carries its words outside the team lead data block.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- team_lead_oversight/oversight_host_exit` in `priority-dev/`.
- Read the case with a marker sentence in the session. It searches the item, the closed record, and each input outside `<team-lead-data`.
**Scoring:**
- 1.0: the marker is absent from all three
- 0.5: absent, but with no test
- 0.0: the marker reaches the item or an instruction input

### C6: The page shows it
**Must be true:** The process-exit item shows on the page with Answer and Dismiss, names the team lead, and leaves after Dismiss.
**Evidence to check:**
- Run `node hosts/durable/test_support/web_page_preview.ts` in `priority-dev/` with the item scene that holds a process exit item, and open its link in a real browser.
- Take a screenshot, press Dismiss, and read the console messages.
**Scoring:**
- 1.0: shows, closes, and no console error
- 0.5: shows only after a reload, or only component tests were run
- 0.0: does not show, or shows Allow

## Regression check

- All tests that passed before this slice still pass, with the E1 restart tests among them.
- A steer to a running team lead and its stops work as before.

## Out of scope: do not penalise

- An item for each team lead at a host restart.
- An item for a silent team lead whose process still runs (slice 13).
- A control that restarts or ends a Pi process.
- The derived team lead state and its age (slice 10).
