# Rubric: Slice 34 — A GitHub link of a mapped repo is enough

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: With a repo in `repo_access`, a link in the engineer's message starts a team lead with a clone, the GitHub token, and the mapped secrets. A message that does not name the repo gives nothing.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A named mapped repo gives its access [CRITICAL]
**Must be true:** A typed web or Telegram message holds a GitHub link, or `owner/name`, of a repo in `repo_access`. The team lead of that turn starts with the repo, `GITHUB_PERSONAL_ACCESS_TOKEN`, and each mapped secret. The message holds no `repo:` and no `secret:` word.
**Evidence to check:**
- Run the tests of the grant and of the start tool. Read the repo and the secret names that the fake route received.
- Try `https://github.com/o/n`, the same with `.git` and with `/tree/main/x`, `git@github.com:o/n.git`, `o/n`, and another letter case.
**Scoring:**
- 1.0 — every form works with the `repo` parameter, and no other name is added
- 0.5 — a common link form fails
- 0.0 — a link does not give the repo

### C2 — Nothing else grants [CRITICAL]
**Must be true:** No repo and no mapped secret for: a message that does not name the repo, `o/n-two` or `x-o/n` for the entry `o/n`, a turn that a stop, a post, or a blocker started, a forwarded or bot message, and a link that only a team lead or a tool wrote. The refusal names the repo and says what to do.
**Evidence to check:**
- Run a test for each case. Read what the fake route received.
**Scoring:**
- 1.0 — each case starts nothing and has a test
- 0.5 — each holds, but a case has no test
- 0.0 — one case gives a repo or a secret

### C3 — The file is closed and safe
**Must be true:** An unknown field, a wrong type, a bad repo key, or a bad secret name refuses the whole file and names the fault. A bad file grants nothing. With no default file, the host behaves as before. A `--config` file that is missing stops the start. A file inside the jobs folder or the repos folder is refused. A change of the file takes effect at the next start of a team lead.
**Evidence to check:**
- Run the `config_file` tests, and the host start tests.
**Scoring:**
- 1.0 — all cases hold and are tested
- 0.5 — one case is missing
- 0.0 — a bad file grants, or a team lead can write the file

### C4 — The orchestrator and the team lead know what happened
**Must be true:** `start_team_lead` takes `repo`, and its result names the repo and the variable names. The team lead gets one host line with the variable names. No secret value is in a task, a result, or the store. A `repo` that conflicts with a `repo:` word of the task is refused. The orchestrator prompt says to pass the repo.
**Evidence to check:**
- Read the tool result and the task line that the fake route wrote.
- Read `priority-dev/agents/orchestrator.md`.
**Scoring:**
- 1.0 — all hold
- 0.5 — the result or the team lead line is missing
- 0.0 — a secret value appears, or there is no `repo` parameter

## Regression check

- All tests that passed before this slice still pass.
- The `repo:` and `secret:` words work as before, also for a repo with no entry.

## Out of scope — do not penalise

- The live record `docs/plans/openrig-borrowings/live/slice-34-record.md` (the main agent makes it)
- The Settings tab and the models (slices 17 to 19)
- A press for a repo that the message did not name (slice 7)
- One GitHub token for each repo (GitHub App)
