# Run the host survival probes

The probes start the Durable host of `priority-dev/hosts/durable/conversation_host/` on a SQLite store file. They call the real model through NVIDIA (`integrate.api.nvidia.com`). They print one line for each event and exit 0 only when the wake worked.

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
tmux send-keys -t slice1 '. ~/.nvm/nvm.sh' Enter
```

The key `NVIDIA_API_KEY` is in `~/priority-dev-vision/.env` (mode 600). Load it into the shell, and never print it:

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

Read the output with `tmux capture-pane -p -t slice1 -S -2000`, or read the two log files. Create `~/priority-dev-vision/runs/` first (`mkdir -p`). Kill the session at the end: `tmux kill-session -t slice1`.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `NVIDIA_API_KEY` | none | NVIDIA key, read by pi-ai (`openrouter/<id>` models read `OPENROUTER_API_KEY`) |
| `PROBE_MODEL` | `nvidia/mistralai/mistral-large-4-1t-a52b` | `provider/modelId` of the orchestrator and the team lead |
| `PROBE_STORE` | a fresh file in the temp folder | SQLite store file |

## Exit codes

- 0: the wake happened as the probe expects.
- 1: the run ended, but the wake did not match.
- 2: the model call failed (`pi.live.runFailure`), for example an expired key. The probe prints the reason.
