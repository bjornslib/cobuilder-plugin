# Host probe

This probe is test equipment for Pi and OMP. It logs stop events, pane activity, keys, and question calls. No marketplace lists it, and no production package imports it.

The load check proves that each host accepts the package. Slice 4 must prove the live events, the overlay, and the question hold.

## Install and list

Open a terminal in the repository root.

### Pi

```sh
pi install ./priority-dev/probes/host-probe
pi list
```

The list contains the path `priority-dev/probes/host-probe`.

### OMP

```sh
omp plugin link ./priority-dev/probes/host-probe
omp plugin list
```

The list contains `host-probe@0.0.0`.

## Remove and list

### Pi

```sh
pi remove ./priority-dev/probes/host-probe
pi list
```

### OMP

```sh
omp plugin uninstall host-probe
omp plugin list
```

The final lists contain no host-probe entry.

## Read the log

Set the log directory before you start a host:

```sh
export HOST_PROBE_DIR="$PWD/priority-dev/reports/logs/host-probe"
```

The probe writes `$HOST_PROBE_DIR/probe.jsonl`. It creates a missing directory. Without `HOST_PROBE_DIR`, it writes `host-probe/probe.jsonl` below the operating system's temporary directory.

```sh
tail -n 50 "$HOST_PROBE_DIR/probe.jsonl"
```

Each line is one JSON object with `at`, `host`, `kind`, and `event`. The record kinds are `stop`, `pane`, `key`, `question`, and `session`.

## Run the slice-4 live probe

A host needs model credentials for this procedure. If credentials are absent, record the blocker and stop. Do not invent a log line.

### Pi

1. Install the package with the Pi commands above.
2. Start Pi in `tmux` from the repository root:

   ```sh
   tmux new-session -s host-probe-pi "cd '$PWD' && HOST_PROBE_DIR='$PWD/priority-dev/reports/logs/host-probe' pi"
   ```

3. Run `/host-probe pane`. Check that the overlay draws, then press `a` to close it.
4. Send two short prompts. Wait for each answer before you send the next prompt.
5. Press `alt+p`. Check that the shortcut opens and focuses the overlay, then press `a`.
6. Run `/host-probe hold`.
7. Ask the agent to call `AskUserQuestion` with one question and two options.
8. Press `a` when the probe pane opens. Check that the agent receives the answer.
9. Run `/host-probe pane` again. Leave the overlay open for the screen capture.
10. Detach from `tmux` with `Ctrl+b`, then `d`.
11. Save the screen and the log, then end the host:

   ```sh
   tmux capture-pane -p -t host-probe-pi > priority-dev/probes/host-probe/records/pi-pane.txt
   tmux kill-session -t host-probe-pi
   mv priority-dev/reports/logs/host-probe/probe.jsonl priority-dev/probes/host-probe/records/pi-probe.jsonl
   ```

### OMP

1. Link the package with the OMP commands above.
2. Start OMP in `tmux` from the repository root:

   ```sh
   tmux new-session -s host-probe-omp "cd '$PWD' && HOST_PROBE_DIR='$PWD/priority-dev/reports/logs/host-probe' omp"
   ```

3. Repeat the pane, two-prompt, and `alt+p` checks from the Pi procedure.
4. Run `/host-probe hold`.
5. Ask the agent to call the built-in `ask` tool with one question and two options.
6. Press `a` when the probe pane opens. Record whether the hold answers the call or the host cuts it off.
7. Run `/host-probe pane` again. Leave the overlay open for the screen capture.
8. Detach from `tmux` with `Ctrl+b`, then `d`.
9. Save the screen, the log, and the first line of the new OMP session file:

   ```sh
   tmux capture-pane -p -t host-probe-omp > priority-dev/probes/host-probe/records/omp-pane.txt
   tmux kill-session -t host-probe-omp
   mv priority-dev/reports/logs/host-probe/probe.jsonl priority-dev/probes/host-probe/records/omp-probe.jsonl
   OMP_SESSION="$(ls -t ~/.omp/agent/sessions/*/*.jsonl | head -n 1)"
   head -n 1 "$OMP_SESSION" > priority-dev/probes/host-probe/records/omp-session-head.json
   ```

10. Remove both packages with the cleanup commands above.
11. Write `probe-record.md`. Answer the four probe questions and quote the record lines that prove each answer.

## Host API differences

- Pi 1.6.0 exposes `session_shutdown` in its installed types. It does not expose `session_stop`. The probe still registers `session_stop` for OMP, so that registration must not be read as evidence that Pi fires it.
- The expected Pi stop event is `agent_settled`. The expected OMP stop event is `session_stop`. The probe also registers `agent_end` and `turn_end` so the live log shows which events fire and whether they repeat.
- The probe registers an `AskUserQuestion` tool for Pi. OMP supplies the built-in `ask` tool. The `tool_call` hook intercepts both external names.
- Intercepted calls use the internal log kind `question`. The external tool names remain `ask` and `AskUserQuestion`.
- The pane uses `ctx.ui.custom` with `overlay: true`, a right-center anchor, and `nonCapturing: true`. The live run must confirm this behavior in each host.
