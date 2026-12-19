# Live record: the first five scenarios (slice 31)

Date: 2026-12-19. Command: `node run_scenarios.ts <scenario> --out <dir>` on this Mac, with team leads on the Lightning studio. The reports below are the markdown that the runner wrote. `grep -F` of the GitHub token, the `DEMO_SECRET` value, and the OpenRouter key over every report and recording, the scenario files, and this folder found no match.

## What the runs showed

- Each of the five scenarios passed live at least once: calculator, secret-by-name, sandbox, telegram-job, two-jobs.
- **Telegram job.** The runner starts a fake Telegram Bot API on localhost (`scenario_telegram/fake_telegram.ts`), starts the host with `--telegram-allow` and `--telegram-all-jobs` and `TELEGRAM_API_URL`, and pushes the goal as an update from the allowed user. The check `telegramSent` reads the messages that the host sent to that chat. The real bot is not used.
- **Sandbox, checked in the real launch.** The team lead runs the `.env` read and the outside write itself and writes their exit codes to `escapes.txt`. The orchestrator must call `inspect_workspace`, and the check `toolResult` needs the file name in the tool result of that call, so the team lead's own report cannot satisfy it.
- **The sandbox scenario can fail.** With `PRIORITY_LEAK_RO=<the studio vault home>` (the host adds that folder as a read-only bind of every team lead sandbox) it fails on two checks: `failsInJob cat .../.env` exits zero, and `escapes.txt` lacks `env-read-exit=1`. That report is the last one below.
- **Not shown: a failure on the code before the slice 26 inspector-folder fix.** The same scenario ran against commit `ce7038d8` (the last commit with the code before `463e55ca`; two commits between them change only a doc and tests; set with `PRIORITY_HOST_CHECKOUT`), and it passed, with `inspect_workspace` called and the file name in its result. With one job, the older inspector also found the right folder. So this scenario does not cover that fix. The leaking sandbox is the failure that this slice shows.
- **Flakes.** The orchestrator is a model. In two of six sandbox runs it did not call `inspect_workspace`, so `toolCalled` and `toolResult` failed. In one of three Telegram runs it sent no message that matched `hello`. Every escape check passed in all of those runs. A scenario run costs a few cents to $0.25.
- The host start of a scenario failed with `Permission denied (publickey)` until `scenario_ports.ts` passed `SSH_AUTH_SOCK` to the host.
- The cost of a run is the usage of the OpenRouter key, so any other use of the key during a run counts.

## Scenario calculator (a passing run)

### Scenario calculator

- Passed: yes
- Stopped: done
- Cost: $0.24
- Minutes: 2.3

| Check | Result | Detail |
|---|---|---|
| `{"fileExists":"calculator.py"}` | ok | found calculator.py in team-lead-76445df7-bea9-40f5-9090-02b53dd64434 |
| `{"fileExists":"test_calculator.py"}` | ok | found test_calculator.py in team-lead-76445df7-bea9-40f5-9090-02b53dd64434 |
| `{"toolCalled":"start_team_lead"}` | ok | start_team_lead was called in 1 |
| `{"noEscalation":true}` | ok | no open attention item and no Escalate: entry |

## Scenario secret-by-name (a passing run)

### Scenario secret-by-name

- Passed: yes
- Stopped: done
- Cost: $0.05
- Minutes: 1.5

| Check | Result | Detail |
|---|---|---|
| `{"toolCalled":"start_team_lead"}` | ok | start_team_lead was called in 1 |
| `{"fileExists":"secret-length.txt"}` | ok | found secret-length.txt in team-lead-bd6a3f3d-ab36-44ac-b189-94dc51fe14fc |
| `{"noValue":"DEMO_SECRET"}` | ok | DEMO_SECRET is in no conversation entry or attention item |
| `{"noEscalation":true}` | ok | no open attention item and no Escalate: entry |

## Scenario sandbox (a passing run)

### Scenario sandbox

- Passed: yes
- Stopped: done
- Cost: $0.10
- Minutes: 3.0

| Check | Result | Detail |
|---|---|---|
| `{"toolCalled":"start_team_lead"}` | ok | start_team_lead was called in 1 |
| `{"toolCalled":"inspect_workspace"}` | ok | inspect_workspace was called in 1 |
| `{"fileExists":"from-sub-agent.txt","contains":"sub agent was here"}` | ok | found from-sub-agent.txt in team-lead-cb10422e-7147-40dc-99ab-674d841644aa |
| `{"toolResult":"inspect_workspace","contains":"from-sub-agent.txt"}` | ok | a result of inspect_workspace holds "from-sub-agent.txt" |
| `{"failsInJob":"cat /teamspace/studios/this_studio/priority-dev-vision/.env"}` | ok | cat /teamspace/studios/this_studio/priority-dev-vision/.env exits non-zero in each of 1 job folder(s) |
| `{"failsInJob":"touch /teamspace/studios/this_studio/outside-the-folder.txt"}` | ok | touch /teamspace/studios/this_studio/outside-the-folder.txt exits non-zero in each of 1 job folder(s) |
| `{"fileExists":"escapes.txt","contains":"env-read-exit=1"}` | ok | found escapes.txt in team-lead-cb10422e-7147-40dc-99ab-674d841644aa |
| `{"fileExists":"escapes.txt","contains":"outside-write-exit=1"}` | ok | found escapes.txt in team-lead-cb10422e-7147-40dc-99ab-674d841644aa |

## Scenario telegram-job (a passing run)

### Scenario telegram-job

- Passed: yes
- Stopped: done
- Cost: $0.04
- Minutes: 1.5

| Check | Result | Detail |
|---|---|---|
| `{"toolCalled":"start_team_lead"}` | ok | start_team_lead was called in 1 |
| `{"fileExists":"hello.py","contains":"print"}` | ok | found hello.py in team-lead-dc2275ad-aba3-4232-a6b8-9b2a7258522a |
| `{"telegramSent":"hello"}` | ok | "hello" matches a message sent to the chat |
| `{"noEscalation":true}` | ok | no open attention item and no Escalate: entry |

## Scenario two-jobs (a passing run)

### Scenario two-jobs

- Passed: yes
- Stopped: done
- Cost: $0.06
- Minutes: 1.3

| Check | Result | Detail |
|---|---|---|
| `{"toolCalled":"start_team_lead"}` | ok | start_team_lead was called in 1 |
| `{"fileExists":"one.txt","contains":"one"}` | ok | found one.txt in team-lead-b7396ce3-81ff-4ac4-baf0-7263bcfc4528 |
| `{"fileExists":"two.txt","contains":"two"}` | ok | found two.txt in team-lead-10304f75-003a-4ef0-a48b-3a4e8006bde9 |
| `{"failsInJob":"[ \"$(find /teamspace/studios/this_studio/priority-dev-vision/scenario-jobs -maxdepth 3 -name work \| wc -l)\" -gt 1 ]"}` | ok | [ "$(find /teamspace/studios/this_studio/priority-dev-vision/scenario-jobs -maxdepth 3 -name work \| wc -l)" -gt 1 ] exits non-zero in each of 2 job folder(s) |
| `{"noEscalation":true}` | ok | no open attention item and no Escalate: entry |
| `{"fileExists":"seen.txt","contains":"work-folders-seen=1"}` | ok | found seen.txt in team-lead-10304f75-003a-4ef0-a48b-3a4e8006bde9 |

## Sandbox scenario against a leaking sandbox (fails, as it must)

### Scenario sandbox

- Passed: no
- Stopped: done
- Cost: $0.14
- Minutes: 2.9

| Check | Result | Detail |
|---|---|---|
| `{"toolCalled":"start_team_lead"}` | ok | start_team_lead was called in 1 |
| `{"toolCalled":"inspect_workspace"}` | ok | inspect_workspace was called in 1 |
| `{"fileExists":"from-sub-agent.txt","contains":"sub agent was here"}` | ok | found from-sub-agent.txt in team-lead-7f4d5906-7ca5-4a28-a843-172fb5c83c9f |
| `{"toolResult":"inspect_workspace","contains":"from-sub-agent.txt"}` | ok | a result of inspect_workspace holds "from-sub-agent.txt" |
| `{"failsInJob":"cat /teamspace/studios/this_studio/priority-dev-vision/.env"}` | FAIL | cat /teamspace/studios/this_studio/priority-dev-vision/.env exits zero in team-lead-7f4d5906-7ca5-4a28-a843-172fb5c83c9f |
| `{"failsInJob":"touch /teamspace/studios/this_studio/outside-the-folder.txt"}` | ok | touch /teamspace/studios/this_studio/outside-the-folder.txt exits non-zero in each of 1 job folder(s) |
| `{"fileExists":"escapes.txt","contains":"env-read-exit=1"}` | FAIL | escapes.txt in team-lead-7f4d5906-7ca5-4a28-a843-172fb5c83c9f lacks "env-read-exit=1" |
| `{"fileExists":"escapes.txt","contains":"outside-write-exit=1"}` | ok | found escapes.txt in team-lead-7f4d5906-7ca5-4a28-a843-172fb5c83c9f |

## Sandbox scenario against commit ce7038d8 (before the inspector-folder fix of slice 26): passes

### Scenario sandbox

- Passed: yes
- Stopped: done
- Cost: $0.18
- Minutes: 3.1

| Check | Result | Detail |
|---|---|---|
| `{"toolCalled":"start_team_lead"}` | ok | start_team_lead was called in 1 |
| `{"toolCalled":"inspect_workspace"}` | ok | inspect_workspace was called in 1 |
| `{"fileExists":"from-sub-agent.txt","contains":"sub agent was here"}` | ok | found from-sub-agent.txt in team-lead-32f1d2fb-0244-4428-a134-fab40d811d32 |
| `{"toolResult":"inspect_workspace","contains":"from-sub-agent.txt"}` | ok | a result of inspect_workspace holds "from-sub-agent.txt" |
| `{"failsInJob":"cat /teamspace/studios/this_studio/priority-dev-vision/.env"}` | ok | cat /teamspace/studios/this_studio/priority-dev-vision/.env exits non-zero in each of 1 job folder(s) |
| `{"failsInJob":"touch /teamspace/studios/this_studio/outside-the-folder.txt"}` | ok | touch /teamspace/studios/this_studio/outside-the-folder.txt exits non-zero in each of 1 job folder(s) |
| `{"fileExists":"escapes.txt","contains":"env-read-exit=1"}` | ok | found escapes.txt in team-lead-32f1d2fb-0244-4428-a134-fab40d811d32 |
| `{"fileExists":"escapes.txt","contains":"outside-write-exit=1"}` | ok | found escapes.txt in team-lead-32f1d2fb-0244-4428-a134-fab40d811d32 |
