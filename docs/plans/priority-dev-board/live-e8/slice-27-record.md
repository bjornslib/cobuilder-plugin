# Slice 27 record: the orchestrator starts knowing its role

Run on 2026-12-28. The orchestrator model was `deepseek/deepseek-v4-pro-0813`
and the stop reader `z-ai/glm-5.4`, through OpenRouter. Times are UTC.

## Given only a goal

The studio host ran commit `f62bc89a`. At 00:43:25 the Telegram stand-in sent:

```
I need a small script primes.py that prints the first 20 prime numbers. Tell me when it is done.
```

From the conversation of the orchestrator:

```
tool-result start_team_lead  name: primes
  task: Write a small script primes.py that prints the first 20 prime numbers.
        Done when primes.py exists and running it prints the first 20 prime
        numbers (2, 3, 5, ... 71). Evidence: the file exists and its output
        matches that sequence.
assistant  Started a team lead on the primes.py task. I'll report when it's done.
input      the stop of the lead, reading: state done, needs_human false
assistant  Done. primes.py is written and verified — running it prints the first 20 prime numbers: ...
```

It named one lead, gave it the goal with how to show that it is met, judged the
stop, and reported in one sentence.

## The five scenarios

Command: `node run_scenarios.ts <name> --out <dir>` on the Mac, with the team
leads on the studio. Each passed with each check ok, and each recorded at least
one stop of a lead.

| Scenario | Commit | Cost | Minutes | Recorded stops |
|---|---|---|---|---|
| sandbox | `f62bc89a` | $0.72 | 2.8 | 1 |
| telegram-job | `f62bc89a` | $0.72 | 2.8 | 2 |
| two-jobs | `e5b7bdb2` | $0.12 | 1.8 | 2 |
| calculator | `bafc0e10` | $0.11 | 2.0 | 1 |
| secret-by-name | `bafc0e10` | $0.04 | 1.6 | 1 |

The orchestrator prompt is the same in the three commits. The lead prompt and the
scenario runner changed in between.

## Runs that did not count

- The first eight runs stopped at once: the worktree of the run had no pinned
  host key file of the studio.
- `calculator` and `two-jobs` failed once with no file in a job folder, and
  `calculator` and `secret-by-name` each passed once with no recorded stop. The
  runner called a run done after 60 s with no new entry, also while a lead still
  worked. Commit `bafc0e10` makes it wait until each lead has stopped.

No key or token value is in this record.
