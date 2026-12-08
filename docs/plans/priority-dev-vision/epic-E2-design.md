# Epic Technical Solution Design: E2 — Remote tools spike

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E2

## Scope and Intent

Coding work runs on a second machine in two forms. In the R1 form, a
Durable team lead runs its tools through pi-env `RemoteExecutionEnv`. In the
R2a form, the host starts `pi --mode rpc` through pi-env `openProcess` and
steers it on stdin. The spike states what a dropped link and a restart do in
each form. A Lightning sandbox is a bonus target.

## Files Touched

- `priority-dev/probes/coding_runs_on_second_machine/`
  - `package.json`
  - `durable_lead_remote_tools.ts`
  - `pi_session_over_pi_env.ts`
  - `link_drop_check.ts`
  - `run.md`
  - `spike-record.md`

## Types & Signatures

```ts
remoteEnv(machine: { host: string; user: string }): RemoteExecutionEnv;      // R1 form
startRpcPi(env: RemoteExecutionEnv, sessionFile: string): Promise<{ stdin: Writable; events: AsyncIterable<object> }>;
sendSteer(stdin: Writable, text: string): void;                              // {"type":"steer","message":text}
```

## Slice Decomposition

1. Slice 4, pi-env tools of a Durable team lead. Needs slice 1.
2. Slice 5, A Pi session over pi-env. Needs nothing from slice 4 except the second machine.

## Test Plan

- Both slices: the blind rubric scores `spike-record.md`.
- Slice 4 quotes a shell tool result and a file edit on the second machine, then a link drop during `sleep 60`.
- Slice 5 quotes the `agent_settled` line, the steer response with its disposition, the link-drop result, and a restart on the same session file.

## Risks & Open Questions

- The second machine needs the pi-env daemon and the Pi CLI. `run.md` lists the install steps.
- An SSH key must not appear in a record. The rubric checks it.
- Pi may not report `agent_settled` after an aborted turn. Slice 5 logs each event.
