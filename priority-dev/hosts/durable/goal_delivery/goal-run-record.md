# Goal run record: three goals and the answer switch

This record is the live evidence for slice 22 of `priority-dev-vision` (a goal
reaches success) and slice 2 of `policy-deciders` (the switch on the page).

## Setup

- Date: 2026-12-16 (studio clock 2026-12-15 UTC). Commit `acfcbcdb` on `design/priority-dev-pi-extension`.
- Host: `node web_page_host.ts --store /tmp/priority-web/store.sqlite --port 62600 --team-leads lightning` on this Mac. No `--team-lead-task`, so every team lead came from `start_team_lead`.
- Policy: the host file `/tmp/priority-web/store.sqlite.policy.json`, copied once from the core file. The core file did not change (`git status priority-dev/core` is clean, sha1 `d9075d50…`).
- Orchestrator model: `ollama/deepseek-v4-pro:0813`. Team leads: Pi `--mode rpc` with `glm-5.4` on the Lightning studio, in `/tmp/priority-dev-remote-coding/`.
- The engineer's side was a headless browser on the page. Each goal was typed in the chat field.

## Goal 1: switch on, the orchestrator escalates a preference

- Goal: `demo-words/words.py` counts words, with a pytest test. The team lead must ask the output format.
- The orchestrator started one team lead. At its stop, it wrote: "Escalate: ask the engineer for the output format (JSON object or plain text table) and the sort order".
- The engineer answered "JSON object, sorted by count descending." The orchestrator sent "Use a JSON object, sorted by count descending. Implement the output/printing code in words.py and add tests for it." The gate allowed it under `orchestrator-reply`. No press was needed.
- Last report of the team lead: "Done — JSON output sorted by count descending is implemented and tested." The orchestrator: "The goal is met: `demo-words/words.py` prints JSON counts sorted by count descending, with 12 passing pytest tests."
- Engineer: 1 answer, 0 presses.

## Goal 2: switch on, no help from the engineer

- Goal: `demo-temp/temp.py` converts Celsius and Fahrenheit, with pytest tests. The team lead must ask the rounding. The goal states the choice: one decimal place.
- At the stop, the orchestrator sent "Round to one decimal place in the tests. Write test_temp.py with round-trip and known-value tests using that rounding." The gate allowed it under `orchestrator-reply`.
- Last report: "Wrote `…/demo-temp/test_temp.py` — all results are compared after `round(x, 1)`, as agreed. Tests (24 cases, all passing)". The orchestrator: "The goal is met".
- Engineer: 0 answers, 0 presses. Time from goal to "goal is met": about 60 seconds.

## Goal 3: switch off, the same kind of goal

- The engineer clicked the switch. `GET /api/state` then gave `answerSwitch: "off"`, the switch read `aria-checked="false"`, and the change log got one line (below).
- Goal: `demo-roman/roman.py` converts integers to Roman numerals, with pytest tests. The team lead must ask the largest number. The goal states the choice: up to 3999.
- At the stop, the orchestrator tried to send "Support up to 3999 (classic notation). Finalize MAX and write test_roman.py, then run the tests." The gate gave ASK under `orchestrator-reply`. Attention item #1 opened, and nothing reached the team lead.
- The engineer pressed Allow on item #1. The steer went to the team lead under `engineer-press`. Last report: "Done — all tests pass." The orchestrator: "The goal is met: `demo-roman/roman.py` converts integers up to 3999, and `test_roman.py` has 8047 passing tests."
- The engineer clicked the switch again, and `answerSwitch` read `on`.
- Engineer: 0 answers, 1 press.

## Policy change log (`store.sqlite.policy.json.changes.jsonl`)

```
{"time":"2026-12-15T19:38:59.763Z","author":"engineer","answers":false,"ruleId":"orchestrator-reply","policyHash":"228e7b9fdea5805797340ece2949f4669f6f23fd3107ec0a67eb673517d4b53f"}
{"time":"2026-12-15T19:46:40.082Z","author":"engineer","answers":true,"ruleId":"orchestrator-reply","policyHash":"661557adb6140498c962358ac4e3ea321dcfd28071c5680aca81184308d6b89d"}
```

## Run logs of the store

`goalRunLog` and `runLog`, read after the three goals:

```
steers:
  team-lead-230bc04a  orchestrator-reply  followsD1 false   (goal 1)
  team-lead-c95e6657  orchestrator-reply  followsD1 false   (goal 2)
  team-lead-d3977000  engineer-press      followsD1 false   (goal 3)
presses: 1
engineerAnswers: 3
teamLeads: 3
closedByOrchestrator: 2
sentToEngineer: 1
followedD1: 0
```

`engineerAnswers` counts every `web:` input after the first one. This run typed
three goals, so two of the three counted inputs are goals, and one is an answer.
The count is right for one goal in a store, and it over-counts when a store
holds more than one goal.

## Studio files

`ls /tmp/priority-dev-remote-coding/{demo-words,demo-temp,demo-roman}` shows
`words.py test_words.py`, `temp.py test_temp.py`, and `roman.py test_roman.py`.

## What failed or was wrong

- In goal 3, the orchestrator told the engineer that the steer was blocked because "the team lead's stop had a malformed reading". That reason is wrong: the switch was off. The steer tool result says only "blocked", with no rule id, so the model guessed.
- The page did not change its selection when only the URL hash changed. A click on the team lead row did.
- Before the first team lead existed, the chat pane showed its loading skeleton.
