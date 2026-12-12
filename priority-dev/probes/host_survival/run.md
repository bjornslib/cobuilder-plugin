# Run the host survival probes

The probes start the Durable host of `priority-dev/hosts/durable/conversation_host/` on a SQLite store file. The slice 1 probes call the real model through NVIDIA (`integrate.api.nvidia.com`). The slice 2 probe calls Ollama Cloud (`ollama.com/v1`). They print one line for each event and exit 0 only when the wake worked.

Machine: the Lightning box (`ssh lightning`), Ubuntu 24.04, Node 22.19 or later. Durable needs Node 22.19.0 or later, and Node 22 prints an `ExperimentalWarning` for `node:sqlite`.

## 1. Get the code to the box

From `priority-dev/` in the worktree. The box has no `rsync`, so use `tar`:

```sh
tar --exclude node_modules -cf - package.json core/package.json hosts/pi/package.json probes/host-probe/package.json hosts/durable probes/host_survival \
  | ssh lightning 'mkdir -p ~/priority-dev-vision/priority-dev && cd ~/priority-dev-vision/priority-dev && tar -xf -'
```

## 2. Install on the box

`npm install` at the workspace root fails on npm 10.9.9 (`Cannot read properties of null (reading 'edgesOut')`, while it resolves the `vitest` peers). Install the host package alone, and link the probe folder to its `node_modules`, as a workspace install would:

```sh
ssh lightning
. ~/.nvm/nvm.sh
cd ~/priority-dev-vision/priority-dev/hosts/durable
npm install --workspaces=false --no-package-lock
ln -sfn ../../hosts/durable/node_modules ../../probes/host_survival/node_modules
npm ls --workspaces=false --depth=0
```

## 3. Run in tmux

```sh
tmux new-session -d -s slice1 -x 200 -y 50
sleep 2   # let the shell start, or the first keys are lost
tmux send-keys -t slice1 '. ~/.nvm/nvm.sh' Enter
```

The keys `NVIDIA_API_KEY` and `OLLAMA_API_KEY` are in `~/priority-dev-vision/.env` (mode 600). Load them into the shell, and never print them:

```sh
tmux send-keys -t slice1 'cd ~/priority-dev-vision/priority-dev/probes/host_survival && set -a && . ~/priority-dev-vision/.env && set +a' Enter
```

An Agents report wakes the idle orchestrator:

```sh
tmux send-keys -t slice1 'node wake_on_agents_report.ts 2>&1 | tee ~/priority-dev-vision/runs/wake_on_agents_report.log' Enter
```

An admitted host input wakes the idle orchestrator:

```sh
tmux send-keys -t slice1 'node wake_on_host_input.ts 2>&1 | tee ~/priority-dev-vision/runs/wake_on_host_input.log' Enter
```

## 4. Slice 2: a host kill keeps every report

The probe uses Ollama Cloud: the orchestrator runs on `ollama/deepseek-v4-pro:0813`, and the team lead runs on `ollama/glm-5.4`. `startHost` builds the `ollama` provider itself (OpenAI-compatible, base URL `https://ollama.com/v1`, key `OLLAMA_API_KEY`). Run it in a tmux session `slice2`, set up as in step 3:

```sh
tmux new-session -d -s slice2 -x 200 -y 50
sleep 2
tmux send-keys -t slice2 '. ~/.nvm/nvm.sh' Enter
tmux send-keys -t slice2 'cd ~/priority-dev-vision/priority-dev/probes/host_survival && set -a && . ~/priority-dev-vision/.env && set +a' Enter
tmux send-keys -t slice2 'node host_kill_and_restart.ts 2>&1 | tee ~/priority-dev-vision/runs/host_kill_and_restart.log' Enter
```

The probe starts a child host process with `--host`. It delegates one task to a team lead. When the orchestrator has answered the spawn and sits idle, and the team lead works, the probe waits `PROBE_KILL_DELAY_MS` and sends `SIGKILL` to the child. It then restarts the host in its own process on the same store file, waits for the report and the orchestrator's answer, waits 3 more seconds, prints both transcripts, and prints `verdict: <json>`. Exit code 0 means: killed by `SIGKILL`, one `[Agent result]` input, the orchestrator and the team lead resumed, and the orchestrator answered the report. Exit code 4 means that the team lead finished before the kill: use a longer `PROBE_TASK`.

The probe logs each chat request of the child and of the restarted host (the model and the newest message), so the log shows whether a model call was sent again after the restart. It never prints a key.

Read the output with `tmux capture-pane -p -t slice1 -S -2000`, or read the two log files. Create `~/priority-dev-vision/runs/` first (`mkdir -p`). Kill the sessions at the end: `tmux kill-session -t slice1`, `tmux kill-session -t slice2`.

## 5. Slice 3: the waiting-work report beside a live host

`host_for_waiting_work.ts` starts a real host on `PROBE_STORE`, delegates a long task, prints `DELEGATED` and `SETTLED`, and keeps the host open for `PROBE_LINGER_MS` (default 180000). Run it in window 0 of a tmux session `slice3`, set up as in step 3. In window 1, take reports on the same store while the team lead works, and once after `SETTLED`:

```sh
node --no-warnings ../../hosts/durable/waiting_work_report/waiting_work_report.ts "$PROBE_STORE"
sha256sum "$PROBE_STORE" "$PROBE_STORE-wal"   # before and after a report: the hashes must match while the host is idle
```

Kill the session at the end: `tmux kill-session -t slice3`.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `NVIDIA_API_KEY` | none | NVIDIA key, read by pi-ai (`openrouter/<id>` models read `OPENROUTER_API_KEY`) |
| `OLLAMA_API_KEY` | none | Ollama Cloud key, read for `ollama/<id>` models (slice 2) |
| `PROBE_MODEL` | slice 1 probes: `nvidia/mistralai/mistral-large-4-1t-a52b`; slice 2 probe: `ollama/deepseek-v4-pro:0813` | `provider/modelId` of the orchestrator (and of the team lead, in the slice 1 probes) |
| `PROBE_TEAM_LEAD_MODEL` | `ollama/glm-5.4` | slice 2 probe: `provider/modelId` of the team lead |
| `PROBE_TASK` | squares of 1 to 120, one line each | slice 2 probe: the task of the team lead. It must run longer than `PROBE_KILL_DELAY_MS` |
| `PROBE_KILL_DELAY_MS` | `1500` | slice 2 probe: wait after the team lead works, before `SIGKILL` |
| `PROBE_STORE` | a fresh file in the temp folder | SQLite store file |

## Exit codes

- 0: the wake happened as the probe expects.
- 1: the run ended, but the wake did not match.
- 2: the model call failed (`pi.live.runFailure`), for example an expired key. The probe prints the reason.
