# Epic Technical Solution Design: E1 — Durable host spike

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E1

## Scope and Intent

One Durable 1.8 host on the Lightning box runs an orchestrator and one team
lead, both Durable conversations. The spike shows that an Agents report and
an admitted host input wake the idle orchestrator, and that a host kill
keeps every report once. It also gives a read-only waiting-work report. It
builds no route, gate, or channel.

## Files Touched

- `priority-dev/probes/orchestrator_wakes_and_survives_restart/`
  - `package.json`
  - `wake_on_agents_report.ts`
  - `wake_on_host_input.ts`
  - `host_kill_and_restart.ts`
  - `run.md`
  - `spike-record.md`
- `priority-dev/hosts/durable/one_host_keeps_every_conversation/`
  - `orchestrator_host.ts`
  - `orchestrator_host.test.ts`
  - `host_input.ts`
  - `host_input.test.ts`
- `priority-dev/hosts/durable/engineer_sees_waiting_work/`
  - `waiting_work_report.ts`
  - `waiting_work_report.test.ts`
  - `fixtures/store.sqlite`

## Types & Signatures

```ts
// one_host_keeps_every_conversation/orchestrator_host.ts and host_input.ts
startHost(opts: { storeFile: string; model: string }): Promise<{ harness: Harness; orchestratorId: string }>;
admitHostInput(harness: Harness, orchestratorId: string, text: string, requestId: string): Promise<void>;
// engineer_sees_waiting_work/waiting_work_report.ts
waitingWorkReport(storeFile: string): { conversations: { id: string; role: string; busy: boolean }[];
  pendingSteers: object[]; attention: object[] };
```

## Slice Decomposition

1. Slice 1, The orchestrator wakes. Needs nothing.
2. Slice 2, A host kill keeps every report. Needs slice 1.
3. Slice 3, Waiting-work report. Needs slice 1 for a real store. Its unit test uses a fixture.

## Test Plan

- Slices 1 and 2: the blind rubric scores `spike-record.md`. The record quotes the run output, the commit of the probe, and the versions.
- Slice 2: a scripted run sends `kill -9` while the team lead works, restarts the host, and counts the `[Agent result]` inputs of the orchestrator.
- Slice 3: `engineer_sees_waiting_work/waiting_work_report.test.ts` reads a fixture store, checks the JSON shape, and checks that the file bytes do not change.

## Risks & Open Questions

- The npm name of pi-durable-components Agents is not confirmed. Slice 1 records it.
- SQLite may refuse a read-only open while the host writes. Slice 3 records the open mode that works.
- The Lightning box may stop the process on idle. The record states the machine type.
