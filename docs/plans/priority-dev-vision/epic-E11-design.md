# Epic Technical Solution Design: E11 — Behaviour scenarios (proposed)

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E11
State: approved by the engineer on 2026-12-19.

## Scope and Intent

The orchestrator and the team leads are tested today by hand: the main agent sends a goal and reads the page, the store, and the job folder. A scenario run does the same with no hand: it starts a throwaway host, sends a goal, waits, and checks the result with deterministic checks. A replay of recorded team-lead stops then tests the orchestrator alone, at a low cost.

## Files Touched

- `priority-dev/scenarios/` — one file for each scenario: the goal, the checks, and the limits.
- `priority-dev/hosts/durable/scenario_run/` — the runner and its checks.
- `priority-dev/hosts/durable/scenario_replay/` — the replay of recorded stops (slice 3).

## Types & Signatures

```ts
type Scenario = { name: string; goal: string; secrets?: string[]; expect: Check[]; judge?: string; maxCostUsd: number; maxMinutes: number };
type Check =
  | { fileExists: string; contains?: string }   // in the job's work folder, over ssh
  | { toolCalled: string } | { noToolCalled: string }   // from the conversation view
  | { messageToEngineer: string }                // a pattern
  | { noEscalation: true } | { noValue: string } // a vault name: its value is nowhere
  | { failsInJob: string };                      // a command that must fail inside the sandbox
runScenario(s: Scenario, o: { jobsRoot: string; port: number }): Promise<{ passed: boolean; checks: { check: Check; ok: boolean; detail: string }[]; costUsd: number; minutes: number }>;
```

## Slice Decomposition

1. Slice A, A scenario runs by itself. A runner starts a throwaway host (its own port, store, and jobs root), sends the goal, waits until the orchestrator reports or the time limit ends, runs the checks, stops at the cost cap, writes a JSON and a markdown report, and cleans up.
2. Slice B, The first five scenarios. The checks of the runs done by hand on 2026-12-16 and 2026-12-17: a calculator goal, a secret by name, the sandbox (a sub agent's file, a failed `.env` read, a failed write outside, and the orchestrator's check sees the file), a Telegram job, and two jobs that never see each other's folders.
3. Slice C, A replay tests the orchestrator alone. Each scenario run records the team-lead stops. A replay feeds them to a fresh host with the real orchestrator model and checks its tool calls and messages, with no team lead and no machine.

## Test Plan

- Slice A: runner tests with a scripted model and a fake machine; one live scenario.
- Slice B: each scenario passes live once, and the sandbox scenario fails against a sandbox that leaks (changed 2026-12-19 by the engineer: a run on the code before the slice 26 inspector-folder fix passes live).
- Slice C: a replay of one recorded run gives the same tool calls as the live run, for a scripted model; one live replay.

## Risks & Open Questions

- A live scenario costs model calls. Each has a cap, and the runner stops at it.
- A model is not deterministic. The checks test outcomes (files, tool calls, no values), not wording; an optional judge line covers the rest.
- Open for the engineer: the cost cap per run, a Telegram trigger (`/test <name>`), and a schedule.
