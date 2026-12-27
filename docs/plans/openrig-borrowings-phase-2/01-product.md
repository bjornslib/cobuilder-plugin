# Product: openrig-borrowings, epics E7 and E2 to E6

Grounded in the design `openrig-borrowings`, ADR-0059, and ADR-0060. The
`consult` tool is not in the planning session, so project memory was not asked.

## Problem

The host runs agents for you, but you cannot easily steer what it runs, or see
what happened.

- You change a model or a repo only with a command line flag.
- A question for you can scroll away.
- No report says what happened in a day.
- You cannot read what a team lead did itself.
- A team lead can say done when a check would fail.
- You cannot give a colleague the set up of a job.

## Success metric

Each question to you is an open item until it closes with one stated reason.
Target: every `Escalate:` answer and every blocked steer in one week of use. The
day report counts both, so the measure needs no extra tool.

## Announcement: the blog post before the feature

You now set models and repos on the web page. Every question for you stays on
the page until you or the facts close it. A daily report tells you what ran,
what was done without you, and what waits. You can read the own work of each
team lead. A job with a check shows met only when the check passed. A team file
lets a colleague start the same job after they read its card.

## Screens

- `mockups/web-settings.html`: the Settings tab.
- `mockups/items.html`: open and closed items.
- `mockups/day-report.html`: the day report.
- `mockups/team-lead.html`: the team lead row and its own session.
- `mockups/team-file-card.html`: the card of a team file.

## Questions for this gate

Each line holds the default that the designs use. On 2026-12-27 the engineer
agreed with every default.

1. Silent stop: is 30 minutes right? Default: fixed, and after a host restart each team lead that is not done gives one item.
2. Day report time: flag or Settings tab? Default: the `--report-at` flag, in host local time.
3. Day report send: with no `--telegram-all-jobs`, each allowed sender gets it. After a crash during a send, the host does not resend.
4. Does your confirm on a team file card name its repo and secrets? Default: yes. A repo in the Settings list does not count.
5. Closing: Dismiss of a "process ended" item closes all items of that team lead. A restart opens none. A new stop or steer withdraws it.
6. Telegram: answer with `#N`, and the host reads no forwarded message. A question stays open when the orchestrator steers anyway. Right?
7. Team file: only `version`, `name`, and `goal` are required. Hidden characters fail, so some emoji fail. The card omits model key names.
8. Models: a changed `--model` now applies to an old store. A start with no `--model` moves it to the default. Right?
9. Sub agents: the host replaces template agent files of the same name, for any package version. The inspector model stays off the page.
10. Page: do you approve P1 and P3 to P10 of the interaction design, with no phone layout? Default: yes.
