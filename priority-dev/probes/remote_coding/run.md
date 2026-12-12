# Run the remote coding probes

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

The verdict has four fields: `shellToolRan`, `fileEdited`, `linkDropOutcome` (`killed`, `survived`, or `not_observed`), and `linkDropSeconds`.

## Lightning sandbox (bonus)

Not tried. The Lightning Sandbox SDK needs its own install and account steps, and the box already gives a real second machine over a network link.
