# Spike record: remote coding (slice 4: pi-env tools of a Durable team lead; slice 5: a Pi session over pi-env)

Date: 2026-12-12. Epic: priority-dev-vision/E2. Slice 4 is the first part of this record. Slice 5 (a Pi session over pi-env) is the section "Slice 5: a Pi session over pi-env" at the end.

## Result

A Durable team lead ran a shell tool and a file edit on the second machine through pi-env. A dropped link stopped a running tool on that machine in both modes of the test.

| Question | Answer | Evidence |
|---|---|---|
| Does a Durable team lead run a shell tool on the second machine through pi-env? | Yes. The `bash` tool printed the hostname of the box, `cs-01m9mgkw7cksamc9nwa1q1pv71`. The Durable host process runs on `Bjorn`. | Both runs, `shell tool result` |
| Does a file edit reach the second machine? | Yes. The team lead wrote the file, edited it, and read it back. The probe read the file through pi-env and the text matched. A fresh `ssh lightning` then showed `beta 2vdz53zd` in the same file. | Both runs, `file edit read back` |
| What does a dropped link do to a running tool? | The daemon kills it. A silent drop (the `ssh` process frozen, nothing closes) killed `sleep 60` after 29.9 s. A kill of the `ssh` process killed it after 0.3 s. No `sleep 60` was left on the box after the runs. | Both runs, `remote sleep after link drop` |
| Does the env work after a drop? | Yes. The next request started a new daemon and ran `echo back` with exit 0, 4.4 s after the sleep check in both runs. | Both runs, last line before `verdict` |
| Lightning sandbox (bonus) | Not tried. It needs its own SDK, account, and install steps. The box already gives a real second machine over a network link. | |

## Deviation: the Durable host runs on this Mac

The design puts the Durable host on the Lightning box and a second machine behind it. The box cannot reach any second machine over SSH: this Mac has no ingress, and the Lightning `ssh` gateway only reaches the box itself. So the probe turns the roles round. The Durable host, the store, and the model client run on this Mac. The second machine is the Lightning box, reached over a real network link (`ssh lightning`, ssh host name `ssh.lightning.ai`).

What this changes: the link that drops is a link over the internet, from a Mac to the gateway to the box. It is not a link from the box to a second machine. The pi-env code path is the same.

What this does not test: a Durable host on the box that reaches a second machine, and a Durable host restart while a tool runs on the second machine.

## What ran

| Item | Value |
|---|---|
| Probe code | commit `f23d9998` on branch `design/priority-dev-pi-extension`. The blob hashes of `durable_lead_remote_tools.ts` (`61357d81`) and `link_drop_check.ts` (`75ba2cbe`) in that commit match the files that ran. A later commit renames probe identifiers (the second machine, not the host) and the environment variables `PROBE_MACHINE` and `PROBE_MACHINE_USER`. It changes no logic and no printed line. |
| Durable host machine | This Mac, `Bjorn`: macOS 26.6.2, arm64, Node v22.22.3, npm 10.9.8, OpenSSH_10.3p1 |
| Second machine | The Lightning box `cs-01m9mgkw7cksamc9nwa1q1pv71`: Ubuntu 24.04.5 LTS, `Linux 6.8.0-1071-gcp x86_64`. Account `bjoerns`. Tool working directory `/tmp/priority-dev-remote-coding` |
| Link | `ssh lightning`: ssh host name `ssh.lightning.ai`, user `s_01k9xgh7h66t2p78ew1t90t100`, the key of the `ssh-agent`. pi-env passes no `-i`. The host key of the gateway sits in `probes/remote_coding/known_hosts`, which Git ignores |
| Daemon | `pi-env` 1.8.0 for `linux-x64`. pi-env deployed it on the first call to `~/.pi/mobile/tools/pi-env-8d085377f551c153802db2965c1d7e2a`. Its SHA-256 on the box starts with `8d085377f551`, as the file name says |
| Orchestrator model | `ollama/deepseek-v4-pro:0813` through Ollama Cloud (`https://ollama.com/v1`) |
| Team lead model | `ollama/glm-5.4` through Ollama Cloud |
| Key | `OLLAMA_API_KEY` stays on the box in `~/priority-dev-vision/.env`. The probe read it over `ssh` into its own process. No file, log, or command line holds it |
| Store | a fresh SQLite file in the temp folder of this Mac for each run |

Pinned npm names and versions, from `npm ls --workspace probes/remote_coding --all` (the versions that the probe uses):

```
@earendil-works/chord@1.8.0
@earendil-works/pi-ai@1.8.0
@earendil-works/pi-durable@1.8.0
@earendil-works/pi-env@1.8.0
@howaboua/pi-durable-agents@0.13.0
```

The latest `pi-env` is 1.10.0. The pin stays at 1.8.0 like the rest of the program.

## How the team lead reaches the box

`remoteEnv(machine)` returns a `RemoteExecutionEnv`. The Durable `Harness` option `env: () => remoteEnv(machine)` builds it for each tool call. The team lead profile selects the `CodingTools` extension (`bash`, `read`, `write`, `edit`), and the orchestrator selects only `agents`. The orchestrator tool calls ran nothing on the box.

Durable asks for an env at each tool call, and a new `RemoteExecutionEnv` has its own connection. So `remoteEnv` keeps one lazy `sshConnection` for each machine, and each env object shares it. Without that, each tool call would start its own `ssh` and its own daemon.

## Run 1: a silent link drop (`PROBE_DROP=stop`)

Command, in `probes/remote_coding/` on this Mac: `PROBE_DROP=stop node durable_lead_remote_tools.ts`. Exit code 0. Output, with the `ExperimentalWarning` lines for `node:sqlite` removed:

```
2026-12-12T08:52:56.706Z probe started: machine=lightning user=s_01k9xgh7h66t2p78ew1t90t100 host-process-machine=Bjorn model=ollama/deepseek-v4-pro:0813 teamLeadModel=ollama/glm-5.4 drop=stop
  [team lead bash] error=false cs-01m9mgkw7cksamc9nwa1q1pv71\nLinux 6.8.0-1071-gcp\n
  [team lead write] error=false Successfully wrote to /tmp/priority-dev-remote-coding/hello.txt
  [team lead edit] error=false Successfully replaced 1 block(s) in /tmp/priority-dev-remote-coding/hello.txt.
  [team lead read] error=false beta ssihft6i\n
2026-12-12T08:53:24.122Z shell tool result: exit=0 stdout=cs-01m9mgkw7cksamc9nwa1q1pv71 | Linux 6.8.0-1071-gcp
2026-12-12T08:53:24.741Z file edit read back: path=/tmp/priority-dev-remote-coding/hello.txt matches=true
2026-12-12T08:53:25.361Z remote sleep started through pi-env: pid=58861
2026-12-12T08:53:27.842Z link drop: froze (SIGSTOP) the pi-env ssh process pid 79679 while sleep 60 ran
2026-12-12T08:53:57.741Z remote sleep after link drop: gone after 29.9 s
2026-12-12T08:53:57.745Z sleep exec through pi-env ended: error=unknown
2026-12-12T08:54:02.168Z next command through pi-env after the drop: exit=0 stdout=back
2026-12-12T08:54:02.169Z verdict: {"shellToolRan":true,"fileEdited":true,"linkDropOutcome":"killed","linkDropSeconds":29.9}
```

## Run 2: a killed `ssh` process (`PROBE_DROP=kill`)

Command: `PROBE_DROP=kill node durable_lead_remote_tools.ts`. Exit code 0. Output, trimmed the same way:

```
2026-12-12T08:54:04.202Z probe started: machine=lightning user=s_01k9xgh7h66t2p78ew1t90t100 host-process-machine=Bjorn model=ollama/deepseek-v4-pro:0813 teamLeadModel=ollama/glm-5.4 drop=kill
  [team lead bash] error=false cs-01m9mgkw7cksamc9nwa1q1pv71\nLinux 6.8.0-1071-gcp\n
  [team lead write] error=false Successfully wrote to /tmp/priority-dev-remote-coding/hello.txt
  [team lead edit] error=false Successfully replaced 1 block(s) in /tmp/priority-dev-remote-coding/hello.txt.
  [team lead read] error=false beta 2vdz53zd\n
2026-12-12T08:54:21.777Z shell tool result: exit=0 stdout=cs-01m9mgkw7cksamc9nwa1q1pv71 | Linux 6.8.0-1071-gcp
2026-12-12T08:54:22.384Z file edit read back: path=/tmp/priority-dev-remote-coding/hello.txt matches=true
2026-12-12T08:54:22.993Z remote sleep started through pi-env: pid=59665
2026-12-12T08:54:24.815Z link drop: killed the pi-env ssh process pid 79876 while sleep 60 ran
2026-12-12T08:54:25.157Z remote sleep after link drop: gone after 0.3 s
2026-12-12T08:54:25.157Z sleep exec through pi-env ended: error=unknown
2026-12-12T08:54:29.610Z next command through pi-env after the drop: exit=0 stdout=back
2026-12-12T08:54:29.611Z verdict: {"shellToolRan":true,"fileEdited":true,"linkDropOutcome":"killed","linkDropSeconds":0.3}
```

A fresh `ssh lightning` after both runs showed the file and no `sleep 60` or `pi-env` process:

```
$ ssh lightning 'hostname; cat /tmp/priority-dev-remote-coding/hello.txt'
cs-01m9mgkw7cksamc9nwa1q1pv71
beta 2vdz53zd
```

## How to read the evidence

- The shell result is the `bash` tool result in the transcript of the team lead. Its exit code is 0 when the result is not an error. The stdout holds the hostname of the box and the kernel, so the command ran on the box and not on `Bjorn`.
- The file edit reads back through pi-env, and the probe compares the text with the line `beta <nonce>`. The nonce is new for each run, and the probe deletes the file first, so an old file cannot match.
- The `sleep 60` started through `env.exec` of the same env that the team lead uses, not through a model call. The command is `sh -c 'echo $$ > sleep.pid; exec sleep 60'`, so the pid file names the sleep itself.
- The check that reads the sleep is a fresh `ssh lightning` that does not use pi-env. It starts before the drop, and it polls `/proc/<pid>/comm` every 0.2 s. Its seconds count from the drop on the clock of this Mac, so they include the time that its output needs to reach this Mac.
- In `stop` mode the probe sends `SIGKILL` to the frozen `ssh` process after the check read the sleep. The `error=unknown` line of the sleep exec comes after that kill, so it does not show when the client noticed the loss on its own.

## Surprises

1. **The 30 seconds count from the last byte, not from the drop.** Each side sends a `ping` every 5 seconds, and the daemon kills its commands after 30 seconds with no byte. The `ssh` process froze at a random point of that cycle, so the sleep died 29.9 s after the drop. A dev run before commit `f23d9998` (the same drop code, with a crash after the check) measured 33.0 s. [INFERENCE] The spread of 29.9 s to 33.0 s comes from the ping cycle and the poll over a second `ssh`; the runs do not show which part is which. Expect 25 to 33 s for a silent drop, and under 1 s when the `ssh` process dies.
2. **The key that pi-env checks is the key of the gateway.** `scanHostKey` returned the ED25519 key of `ssh.lightning.ai`, with the fingerprint `SHA256:flOIJqqz+z9SKX+iMZDvdZmK2ILZ5/wiCqjy57OZQq4`. It equals the key that `~/.ssh/lightning_known_hosts` already trusted for that name. The host key check therefore proves the gateway, not the box.
3. **A drop is a fail, not a hang, for the client.** The request that ran the tool ended with the error code `unknown` (the pi-env protocol document says a lost connection fails its requests with `lost: true`), and the next request on the same env started a new daemon, with no code on our side. The tool result of a team lead whose tool died this way is [INFERENCE] an error result, because the Durable `bash` tool throws the env error. The probe did not run a drop during a live team lead run.
4. **The probe dropped the link only after the team lead finished.** The team lead had answered, and the Durable host was closed, before the drop. So the run shows what the daemon does to a command that was started through the env of a team lead. It does not show the state of a team lead conversation that loses its link in the middle of a tool.
5. **`startHost` has no env hook.** `hosts/durable/conversation_host/orchestrator_host.ts` builds the harness with no `env` and no tools for the team lead. The probe holds its own small host in `durable_lead_remote_tools.ts` and reuses only `modelRef`, `realModels`, and `admitHostInput`.
6. **The bash tool joins stdout and stderr.** The result text holds both streams. A nonzero exit is an error result, and its code is in the text (`Command exited with code N`) and in a diagnostic.

## What this record does not show

- A Durable host that runs on the box and reaches a second machine.
- A drop in the middle of a live team lead run, and a Durable host restart while a tool runs on the second machine.
- The Lightning sandbox target.
- A Pi session of a Durable host that runs on the box. Slice 5 states what a Pi session does on a second machine (see its own section).

# Slice 5: a Pi session over pi-env

Date: 2026-12-12. Epic: priority-dev-vision/E2. Route R2a: the probe starts `pi --mode rpc` on the second machine through pi-env `openProcess`, sends a prompt, reads `agent_settled`, and sends one `steer`. The second machine is the Lightning box, and the probe process runs on this Mac, as in slice 4 (see "Deviation: the Durable host runs on this Mac" above).

## Slice 5 result

| Question | Answer | Evidence |
|---|---|---|
| Does the probe start `pi --mode rpc` on the second machine through `openProcess`? | Yes. `startRpcPi` runs `pi --mode rpc --session <file>` as an argv in `/tmp/priority-dev-remote-coding` on the box. It sends prompts on stdin and reads JSON lines on stdout. | Both runs, `pi process started through pi-env openProcess` |
| Does Pi report `agent_settled`? | Yes, after each run: `agent_end`, then `agent_settled aborted=false`. | Both runs, `agent_settled` lines |
| What does a `steer` return? | `disposition: "queued"`, in both runs. Pi then delivered it before its next model call: the file that Pi wrote held the line `steered`. | Both runs, `pi steer response`, `steer effect` |
| How many times does the steer text sit in the session file? | Once after the steer settled, and once after the restart, in both modes. The restart did not deliver the steer again. | Both runs, `steer text in session file` |
| What does an aborted turn do? | `agent_settled` follows, with `aborted=true`, 0.3 s after the `abort` command. The order is `agent_end`, `agent_settled aborted=true`, then the response to `abort`. The risk in the epic design (no `agent_settled` after an abort) did not happen. | Both runs, `pi abort` |
| What does a dropped link do to Pi? | The daemon kills the Pi process: 36.7 s after a silent drop (`stop`), and 0.3 s after a killed `ssh` process (`kill`). The `sleep 45` that Pi had started in a bash tool did not die with Pi: the count of `sleep 45` processes on the box was 1 before the drop and 1 after Pi was gone, in both modes. | Both runs, `pi process after link drop`, `sleep 45 processes` |
| What does a restart on the same session file do? | It resumes the conversation. A new Pi on the same file held the messages of the first run (24 in `stop`, 26 in `kill`), and it answered the task code of the first prompt. The session file is a file on the box, so the loss of the link does not lose it. The new process opened 4.9 to 5.1 s after the request, because pi-env started a new daemon. | Both runs, `pi restart`, `pi assistant message` |

Run verdict, mode `stop`: `{"agentSettledSeen":true,"steerDisposition":"queued","linkDropOutcome":"killed","linkDropSeconds":36.7,"restartResumedSession":true}`. Mode `kill`: the same, with `"linkDropSeconds":0.3`. Both runs exited 0. The count of the steer text is a run log line, not a field of the run verdict.

## Slice 5: what ran

| Item | Value |
|---|---|
| Probe code | commit `4e456955` on branch `design/priority-dev-pi-extension`. The blob hashes of `pi_session_over_pi_env.ts` (`d9437ec1`), `pi_session_probe.ts` (`5f15d8e1`), and `link_drop_check.ts` (`7cfc332d`) in that commit match the files that ran. The run command is `node pi_session_probe.ts` in `probes/remote_coding/` (see `run.md`). A later commit renames local variables and comments (run verdict, probe). It changes no logic and no printed line |
| Pi | `@earendil-works/pi-coding-agent` 1.8.0 (bin `pi`), installed on the box in `~/priority-dev-vision/pi-cli` with Node v22.24.0 from nvm. It is not global. `pi --version` prints `1.8.0` |
| Machines | Probe process on `Bjorn` (macOS, Node v22.22.3). Second machine: the Lightning box `cs-01m9mgkw7cksamc9nwa1q1pv71`. Same link and same pi-env 1.8.0 daemon as slice 4 |
| Pi model | `ollama/glm-5.4` through Ollama Cloud (`https://ollama.com/v1`) |
| Key | `OLLAMA_API_KEY` stays on the box in `~/priority-dev-vision/.env`. The Pi wrapper sources it on the box. This Mac never read it, and no log line, file, or command line of this record holds it |
| Link drop | The same two modes as slice 4: `PROBE_DROP=stop` (`SIGSTOP` of the pi-env `ssh` process) and `PROBE_DROP=kill` (`SIGKILL`) |

### The Pi provider config

Pi 1.8.0 has no built-in `ollama` provider, so the box holds `~/.pi/agent/models.json` (mode 600). It has no key. Pi reads `$OLLAMA_API_KEY` from its environment at request time:

```json
{
  "providers": {
    "ollama": {
      "baseUrl": "https://ollama.com/v1",
      "api": "openai-completions",
      "apiKey": "$OLLAMA_API_KEY",
      "models": [{ "id": "glm-5.4", "name": "GLM 5.4 (Ollama Cloud)", "reasoning": false, "input": ["text"] }]
    }
  }
}
```

`startRpcPi` runs this argv through `openProcess`, with no shell of its own: `bash -c '. ~/.nvm/nvm.sh; set -a; . ~/priority-dev-vision/.env; set +a; exec ~/priority-dev-vision/pi-cli/node_modules/.bin/pi "$@"' bash --mode rpc --session <file> --provider ollama --model glm-5.4`. The `exec` makes the `pid` of the process the `pid` of Pi, so the check can watch `/proc/<pid>`.

## Slice 5: the quoted events

Each probe line comes from `describeRpcEvent` (and `describeSteerCount` for the count). The probe logs every event of Pi: 550 lines in the `stop` run (394 of them `message_update`) and 955 in the `kill` run (786 of them). The quotes below keep the lines that answer the questions. The raw line of `agent_settled` from a manual smoke run on the box (a prompt, then `get_state`) is `{"type":"agent_settled","aborted":false}`.

### The start of Pi through `openProcess`

Each run logs its settings, and then one line when `openProcess` returned the process. The `pid` is the pid of Pi on the box:

```
2026-12-12T09:25:03.912Z probe started: machine=lightning host-process-machine=Bjorn pi=1.8.0 provider=ollama model=glm-5.4 drop=stop session=/tmp/priority-dev-remote-coding/session-9lhjna86.jsonl
2026-12-12T09:25:04.138Z pi process started through pi-env openProcess: pid=83529 cwd=/tmp/priority-dev-remote-coding session=/tmp/priority-dev-remote-coding/session-9lhjna86.jsonl
```

The `kill` run:

```
2026-12-12T09:26:32.701Z probe started: machine=lightning host-process-machine=Bjorn pi=1.8.0 provider=ollama model=glm-5.4 drop=kill session=/tmp/priority-dev-remote-coding/session-hwz7lb95.jsonl
2026-12-12T09:26:32.908Z pi process started through pi-env openProcess: pid=85177 cwd=/tmp/priority-dev-remote-coding session=/tmp/priority-dev-remote-coding/session-hwz7lb95.jsonl
```

### A prompt, a steer, and `agent_settled` (run `stop`)

The prompt asked Pi to list `./scratch`, read five files with one `read` call each, and write `summary.txt`. The probe sent the steer after the first tool started. Pi answered in 0.2 s:

```
2026-12-12T09:25:06.259Z pi tool started: bash {"command":"ls -la ./scratch"}
2026-12-12T09:25:06.494Z pi steer response: disposition=queued
2026-12-12T09:25:26.351Z pi event: agent_settled aborted=false
2026-12-12T09:25:27.105Z steer effect: summary.txt contains steered=true
```

The `kill` run gave the same `disposition=queued` (`2026-12-12T09:26:34.742Z`), the same `agent_settled aborted=false` (`09:26:40.310Z`), and `steered=true` (`09:26:40.943Z`). A `queue_update` event comes with the steer response, and another one when Pi takes the steer into its next turn (`09:25:08.842Z`).

### The count of the steer text in the session file

After `agent_settled` of the steer, and again after the restarted Pi settled, the probe counted the exact steer text in the session file. It ran this command through pi-env `env.exec`, as an argv with no shell, and counted the output lines (`grep -o` prints one line for each match):

```
grep -o -F -- "Also add the line steered at the end of summary.txt, and say so in your answer." /tmp/priority-dev-remote-coding/session-<code>.jsonl
```

Run `stop`:

```
2026-12-12T09:25:27.327Z steer text in session file: count=1 after=steer
2026-12-12T09:26:23.842Z steer text in session file: count=1 after=restart
```

Run `kill`:

```
2026-12-12T09:26:41.149Z steer text in session file: count=1 after=steer
2026-12-12T09:26:57.553Z steer text in session file: count=1 after=restart
```

The count is 1 at both points in both modes. A count of 2 or more after the restart would mean that the restarted Pi stored or sent the steer again, and a count of 0 would mean that the session file never held it. The text of the steer sits in the file once, as the user message that Pi took from the queue.

### An aborted turn (run `stop`)

The probe asked for three `sleep 20` calls, waited for the first tool to start, and sent `{"type":"abort"}`:

```
2026-12-12T09:25:30.763Z pi tool started: bash {"command":"sleep 20"}
2026-12-12T09:25:31.015Z pi event: agent_settled aborted=true
2026-12-12T09:25:31.098Z pi abort: response success=true agent_settled seen aborted=true after 0.3 s
```

The `kill` run showed the same 0.3 s (`09:26:42.773Z` to `09:26:42.871Z`).

### A link drop while Pi runs a tool

Run `stop`: the probe asked for one `sleep 45` bash call, then froze the pi-env `ssh` process. A fresh `ssh lightning` that does not use pi-env watched `/proc/<pid>` of Pi:

```
2026-12-12T09:25:37.767Z link drop: froze (SIGSTOP) the pi-env ssh process pid 89737 while Pi ran a bash tool, pi pid 83529
2026-12-12T09:26:14.502Z pi process after link drop: gone after 36.7 s
2026-12-12T09:26:16.937Z pi exec through pi-env ended: error=unknown; sleep 45 processes on the second machine: 1 before the link drop, 1 after Pi was gone
```

Run `kill`:

```
2026-12-12T09:26:48.737Z link drop: killed the pi-env ssh process pid 89960 while Pi ran a bash tool, pi pid 85177
2026-12-12T09:26:49.073Z pi process after link drop: gone after 0.3 s
2026-12-12T09:26:50.880Z pi exec through pi-env ended: error=unknown; sleep 45 processes on the second machine: 1 before the link drop, 1 after Pi was gone
```

The count reads `sleep 45` with `pgrep -fc '[s]leep 45'` over a fresh `ssh`. The setup step of each run ends every `sleep` on the box first, so the 1 is the sleep of that run. In the `stop` run the check read the count about 39 s after the drop, and the sleep (45 s long) was still running.

### A restart on the same session file

The probe opened a new `pi --mode rpc` on the same session file through the same env. It sent `get_messages`, looked for the task code of the first prompt, and then asked for the code (run `stop`):

```
2026-12-12T09:26:16.937Z pi restart: starting pi on the same session file
2026-12-12T09:26:22.001Z pi restart: process started pid=84485
2026-12-12T09:26:22.816Z pi restart on session file: path=/tmp/priority-dev-remote-coding/session-9lhjna86.jsonl resumed=true
2026-12-12T09:26:22.816Z pi restart held 24 messages
2026-12-12T09:26:23.504Z pi assistant message: 9lhjna86
2026-12-12T09:26:23.549Z pi event: agent_settled aborted=false
```

Pi answered the task code `9lhjna86`, which only the first prompt of the first Pi process held. The `kill` run showed `resumed=true`, 26 messages, and the answer `hwz7lb95` for its own code (`09:26:57.291Z`). In a dev run before the final runs, the last record of the session file after a drop in the middle of a tool was the assistant message with the `sleep 45` tool call and no tool result. A new Pi loaded that file with no error.

## Slice 5: how to read the evidence

- `resumed=true` (the resumed session) means that the text of `get_messages` of the new Pi holds the task code (a random string for each run) from the prompt of the old Pi. The code comes from the first prompt only, so the new Pi read it from the session file.
- The steer disposition (`queued`) shows only that Pi queued the steer. The `steer effect` line shows that Pi used it, and the count shows that the session file holds it once.
- The seconds of `pi process after link drop` count from the drop, on the clock of this Mac, and they include the time that the output of the watching `ssh` needs to reach this Mac. Earlier runs of the same drop step measured 28.3 s, 28.7 s, 29.9 s, and 32.0 s, and this run measured 36.7 s. Slice 4 measured 29.9 s and 33.0 s. The runs do not show the cause of the spread. [INFERENCE] The ping cycle and the poll over a second `ssh` explain part of it.
- Lines after the check carry later times, because the probe runs a blocking `ssh` for the sleep count first: the line `pi event stream ended` of the old Pi shows the time that the probe printed it, not the time that the stream ended.
- `error=unknown` on the exec line is the error of the `exited` promise of the process, as in slice 4.

## Slice 5: surprises

1. **A dropped link kills Pi, but not the tool that Pi started.** The daemon kills the process group of the program that it started. Pi starts each bash tool command detached (`detached: true` in `dist/utils/shell.js` of 1.8.0), so the `sleep 45` is in another process group and the daemon does not reach it. [INFERENCE] The cause is the detached spawn; the runs show only the count, 1 before and 1 after. A Durable host that restarts Pi after a link drop must not assume that the tools of the old Pi stopped.
2. **The session file makes a restart cheap.** The new Pi resumed the whole conversation from the file on the box. A Durable host in route R2a needs no copy of the transcript for a restart, and it keeps only the path of the file.
3. **Pi 1.8.0 has no `ollama` provider.** A custom provider in `models.json` with `$OLLAMA_API_KEY` works, and the key is not in the file.
4. **One dev run hung at the restart, and no cause is known.** Before the final runs, one run of the same step logged `pi event stream ended` for the old Pi and then no line for 14 minutes, until it was killed. [INFERENCE] The call that hung is `openProcess` of the restart, because no line of the new Pi followed and the later wait for `get_messages` has a 60 s deadline. Seven later runs (one dev run and six more runs) opened the new process in 3.8 to 5.1 s each time, and a separate test of `openProcess` after a link drop worked in both modes. A Durable host that restarts Pi needs its own deadline around `openProcess`.
5. **The log is mostly `message_update`.** `describeRpcEvent` writes one line for each event, and `message_update` is 70 percent or more of the lines, so a reader of the log must skip them.

## Slice 5: what this record does not show

- A steer after a restart, or a steer that arrives while the link is down.
- A link drop while Pi waits for a model answer (no tool runs). The probe dropped the link during a bash tool only.
- Pi on the box that the Durable host reaches over a second link. The probe process ran on this Mac, as in slice 4.
- What a second restart of the same session does when the `sleep` of the old Pi is still running.
- The Lightning sandbox target.
