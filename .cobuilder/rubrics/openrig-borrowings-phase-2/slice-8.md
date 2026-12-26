# Rubric: Slice 8: The day report reaches Telegram once a day

Feature: openrig-borrowings-phase-2
Epic: openrig-borrowings/E3
Slice goal: At the set time the host sends one report to Telegram. A host restart sends none twice.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Platform: Run the full test command on Linux. Some tests of the first plan need `/proc`. The new tests of this slice use a fake clock and a fake Telegram.

## Criteria

### C1: One report at the set time
**Must be true:** With `--report-at HH:MM`, nothing is sent before that host local time. One report is sent at or soon after it. The next day sends one more. A host that was down at the time sends that report once when it starts later the same day.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- day_report/report_delivery` in `priority-dev/`. Read the fake clock cases that cross two days.
**Scoring:**
- 1.0: all four hold
- 0.5: a late start sends nothing, or one case has no test
- 0.0: nothing is sent, or it is sent before the time

### C2: A restart sends none twice [CRITICAL]
**Must be true:** After a sent report, a restart on the same store sends nothing for that date. A host killed during a send sends no second copy of that date. A report in several parts does not repeat a part.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- day_report/report_delivery` in `priority-dev/`. Read the restart case, and the case whose fake Telegram never answers during the send.
**Scoring:**
- 1.0: no copy in either case
- 0.5: safe after a clean restart only
- 0.0: a date arrives twice

### C3: Only the chat of the engineer gets it [CRITICAL]
**Must be true:** The report goes to the chat of the `--telegram-all-jobs` user, or else to the allowed sender ids. While the all-jobs chat is unknown, the report waits and is not marked sent. No other chat gets it. The bot token shows in no log, error, or stored report.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- day_report/report_delivery` in `priority-dev/`. Read the cases for both settings and for the unknown chat, with the chat ids.
- In the same file, read the search of the log lines and the stored report for the token.
**Scoring:**
- 1.0: all hold
- 0.5: the unknown chat loses the report
- 0.0: another chat gets it, or the token shows

### C4: The message says the same as the records
**Must be true:** The message holds the sections of the report, names each unread source, and tells a quiet day from a partial one. It is built with no model call. Vault values show as markers. Each part holds at most 4096 characters.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- day_report/report_delivery` in `priority-dev/`. Read the case with a throwing source, a marker value, and a long report.
**Scoring:**
- 1.0: all hold
- 0.5: a long report is cut, or one case has no test
- 0.0: a value shows, a failed read says quiet, or a model writes the text

### C5: A failed send is not forgotten
**Must be true:** A refused send is tried again, a bounded number of times, and then reads failed. The next report covers the time since the last sent one. The day route gives the stored report of a past date with its delivery state.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- day_report/report_delivery engineer_channels/web_gateway_day` in `priority-dev/`. Read the failing send cases and the past date case.
**Scoring:**
- 1.0: all hold
- 0.5: a failed period drops out of the next report, or no stored report is readable
- 0.0: one failure stops all later reports

### C6: The flag is checked
**Must be true:** A bad `--report-at` value stops the start with the cause. With no flag, nothing is sent. With the flag and no Telegram token, the host starts and says that delivery is off.
**Evidence to check:**
- Run `npm test --workspace=priority-dev-durable-host -- engineer_channels/web_page_host_report` in `priority-dev/`.
**Scoring:**
- 1.0: all three hold
- 0.5: two hold
- 0.0: a bad value is accepted, or a report is sent with no flag

## Regression check

- All tests that passed before this slice still pass.
- Other Telegram messages arrive once, as before.
- A host stop ends with no timer left running.

## Out of scope: do not penalise

- A setting of the time on the Settings tab, and a time zone flag.
- A second copy by another channel.
- Exactly-once delivery across a crash. A lost report after a crash during a send is accepted.
