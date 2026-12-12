# Spike record: remote coding, slice 4 (pi-env tools of a Durable team lead)

Date: 2026-12-12. Epic: priority-dev-vision/E2. Slice 4. Slice 5 (a Pi session over pi-env) is not part of this record.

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
- Slice 5: a Pi session over pi-env (`pi --mode rpc` through `openProcess`).
