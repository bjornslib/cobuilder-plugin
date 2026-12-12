# Run the remote coding probes

Two probes run from this folder: `durable_lead_remote_tools.ts` (slice 4) and `pi_session_over_pi_env.ts` (slice 5, see "Slice 5: a Pi session over pi-env" below).

The slice 4 probe starts a Durable host on this machine. The orchestrator spawns one team lead, and the team lead runs its tools on a second machine through pi-env (`RemoteExecutionEnv`). Then the probe starts `sleep 60` through pi-env, drops the link, and reads the sleep over a fresh `ssh`.

## Machines

| Role | Machine |
|---|---|
| Durable host, and the models' client | This Mac. It needs Node 22.19 or later and an `ssh-agent` that holds the key of the second machine |
| Second machine, where the tools run | The Lightning box. Reach it with the `ssh` alias `lightning` (ssh host name `ssh.lightning.ai`, user `s_01k9xgh7h66t2p78ew1t90t100`) |

The host normally lives on the Lightning box. The box cannot reach a second machine over SSH: this Mac has no ingress, and the Lightning `ssh` gateway only reaches the box itself. So the probe turns the roles round. The Durable host runs on this Mac, and the second machine is the box, over a real network link.

The second machine needs no install. pi-env deploys its daemon on the first tool call, to `~/.pi/mobile/tools/pi-env-<sha256>`, and checks the SHA-256 before each start. The box needs `sha256sum`.

## 1. Install

From `priority-dev/` in the worktree:

```sh
npm install        # only when node_modules is missing
npm ls --workspace probes/remote_coding --depth=0
```

The probe pins `@earendil-works/pi-env`, `pi-durable`, `chord`, and `pi-ai` to exactly 1.8.0, and `@howaboua/pi-durable-agents` to 0.13.0.

## 2. Trust the host key, once

pi-env checks the host key against its own file, `probes/remote_coding/known_hosts`. Git ignores that file. The scan shows the fingerprint. A fingerprint is not proof, so compare it with a fingerprint from another route, then accept it:

```sh
cd probes/remote_coding
node durable_lead_remote_tools.ts --scan-host-key
ssh-keygen -lf ~/.ssh/lightning_known_hosts          # the fingerprint that you already trusted for ssh.lightning.ai
node durable_lead_remote_tools.ts --accept-host-key 'SHA256:<the fingerprint that matches>'
```

The probe never copies a private key. `ssh` uses the key of the `ssh-agent`, and pi-env passes no `-i`.

## 3. Run the probe

The Ollama Cloud key lives only on the box, in `~/priority-dev-vision/.env`. The probe reads it over `ssh` into its own process environment, and it writes the key nowhere. Run the probe twice, once for each drop mode:

```sh
cd probes/remote_coding
PROBE_DROP=stop node durable_lead_remote_tools.ts 2>&1 | grep -v -i -E 'experimental|trace-warn' | tee /tmp/remote_coding-stop.log
PROBE_DROP=kill node durable_lead_remote_tools.ts 2>&1 | grep -v -i -E 'experimental|trace-warn' | tee /tmp/remote_coding-kill.log
```

Each run takes about 80 seconds. It exits 0 when the shell tool ran, the file edit read back, and the check read the sleep.

- `stop` freezes the `ssh` process that carries the daemon (`SIGSTOP`). The link goes silent, and nothing closes it. The daemon kills its commands after 30 seconds without a byte.
- `kill` kills that `ssh` process (`SIGKILL`). The daemon sees its stdin end.

## 4. The run log

The probe prints one line for each event. `judgeRunLog` in `link_drop_check.ts` reads the lines, and it ignores every line that this grammar does not name. `<iso>` is a UTC time such as `2026-12-12T08:51:30.105Z`.

```text
<iso> shell tool result: exit=<n> stdout=<text>
<iso> file edit read back: path=<p> matches=true|false
<iso> link drop: <how>
<iso> remote sleep after link drop: gone after <n> s
<iso> remote sleep after link drop: still running after <n> s
```

- `shell tool result` comes from the `bash` tool result in the transcript of the team lead.
- `file edit read back` comes from the probe. It reads the file through pi-env after the team lead wrote it and edited it, and it compares the text with the expected line.
- `remote sleep after link drop` comes from a fresh `ssh lightning` that does not use pi-env. It starts just before the drop and polls `/proc/<pid>/comm` of the sleep every 0.2 s for 45 seconds. `<n>` counts from the drop, on this machine's clock. The sleep would end by itself about 58 seconds after the drop, so `gone` before 45 seconds means that the daemon killed it.

The run verdict has four fields: `shellToolRan`, `fileEdited`, `linkDropOutcome` (`killed`, `survived`, or `not_observed`), and `linkDropSeconds`.

## Slice 5: a Pi session over pi-env

The slice 5 probe (`pi_session_probe.ts`, which uses `startRpcPi` and `sendSteer` of `pi_session_over_pi_env.ts`) starts `pi --mode rpc --session <file>` on the second machine through pi-env `openProcess`. It reads the stdout of Pi as JSON lines, and it writes commands to the stdin of Pi. It needs the machines above and the host key of step 2.

### Install Pi on the box, once

Pi is not global on the box. It sits under `~/priority-dev-vision/pi-cli`, pinned to 1.8.0. A plain `npm install` in `~/priority-dev-vision` failed on the box earlier (`npm error Cannot read properties of null (reading 'edgesOut')`), so Pi has its own folder:

```sh
ssh lightning '. ~/.nvm/nvm.sh; mkdir -p ~/priority-dev-vision/pi-cli && cd ~/priority-dev-vision/pi-cli && npm init -y >/dev/null && npm install --save-exact @earendil-works/pi-coding-agent@1.8.0 && ./node_modules/.bin/pi --version'
```

### Give Pi a model: Ollama Cloud

Pi 1.8.0 has no built-in `ollama` provider. Add one to `~/.pi/agent/models.json` on the box. The file holds no key: Pi reads `$OLLAMA_API_KEY` from the environment of its process.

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

Run `chmod 600` on the file, then check the model: `ssh lightning '. ~/.nvm/nvm.sh; ~/priority-dev-vision/pi-cli/node_modules/.bin/pi --offline --list-models glm-5.4'`.

The probe starts Pi with `bash -c '. ~/.nvm/nvm.sh; set -a; . ~/priority-dev-vision/.env; set +a; exec <pi> "$@"' bash --mode rpc --session <file> --provider ollama --model glm-5.4`. The `.env` file on the box gives `OLLAMA_API_KEY`. This Mac never reads the key, and no log line holds it.

### Run it

```sh
cd probes/remote_coding
PROBE_DROP=stop node pi_session_probe.ts > /tmp/pi_session-stop.log 2>&1
PROBE_DROP=kill node pi_session_probe.ts > /tmp/pi_session-kill.log 2>&1
```

Run the two modes one after the other, never together: the setup step of a run ends every `sleep` process on the box. Write the log to a file, because a pipe into `grep` holds the lines until the run ends. Each run takes about 1 minute. It exits 0 when it read `agent_settled`, it read the disposition of the steer, and the check read the Pi process after the link drop.

The steps of one run:

1. Pi gets a prompt that makes it list a folder, read five files, and write a file. After its first tool starts, the probe sends one `steer`. Then it waits for `agent_settled` and reads the file that Pi wrote.
2. Pi gets a prompt for three `sleep 20` tool calls. After the first one starts, the probe sends `{"type":"abort"}` and logs whether `agent_settled` follows.
3. Pi gets a prompt for one `sleep 45` tool call. While it runs, the probe drops the link (`stop` or `kill`, as in step 3 above). A fresh `ssh lightning` that does not use pi-env watches `/proc/<pid>` of Pi, and counts the `sleep 45` processes before the drop and after Pi is gone.
4. A new Pi starts on the same session file, through the same env. The probe sends `get_messages`, checks that the messages hold the task code of the first prompt, and asks Pi for that code.

The probe also counts the exact steer text in the session file, twice: after `agent_settled` of the steer (step 1), and after the restarted Pi settles (step 4). It runs `grep -o -F -- "<steer text>" <session file>` through pi-env `env.exec` as an argv, and counts the output lines. A count of 1 is the expected value. A count of 2 or more after the restart means that the restarted Pi stored or sent the steer again. A count of 0 means that the session file never held the steer.

### The slice 5 run log

`judgeRpcRunLog` in `pi_session_over_pi_env.ts` reads these lines, and it ignores every other line. `describeRpcEvent` writes the `pi event`, `pi steer response`, and `pi response` lines, and `describeSteerCount` writes the `steer text in session file` line, so the grammar has one source. The run verdict does not read the last two lines of the block. The probe logs every event of Pi. It adds `pi tool started` and `pi assistant message` lines, and the verdict does not read them.

```text
<iso> pi event: agent_settled aborted=true|false
<iso> pi event: <type>                          every other event
<iso> pi response: <command> success=true|false
<iso> pi steer response: disposition=queued|handled
<iso> pi steer response: rejected: <error>
<iso> link drop: <how>
<iso> pi process after link drop: gone after <n> s
<iso> pi process after link drop: still running after <n> s
<iso> pi restart on session file: path=<p> resumed=true|false
<iso> steer text in session file: count=<n> after=steer|restart
<iso> pi process started through pi-env openProcess: pid=<n> cwd=<p> session=<p>
```

The run verdict has five fields: `agentSettledSeen`, `steerDisposition` (`queued`, `handled`, `rejected`, or `not_observed`), `linkDropOutcome` (`killed`, `survived`, or `not_observed`), `linkDropSeconds`, and `restartResumedSession`.

## Lightning sandbox (bonus)

Not tried. The Lightning Sandbox SDK needs its own install and account steps, and the box already gives a real second machine over a network link.
