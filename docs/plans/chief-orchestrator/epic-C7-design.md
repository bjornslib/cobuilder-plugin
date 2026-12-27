# Epic Technical Solution Design: C7 - CoBuilder kit

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C7

## Scope and Intent

A build step makes one Pi package, the CoBuilder kit, from the four plugins of the
umbrella (ADR-0062). A gate or a question of a skill raises an Engineer question,
and no model answers it. The plugins stay the one source.

Today the rule `orchestrator-reply` lets a model answer a team lead stop, also a
question. A rule of the policy with the verdict ASK stops that for a waiting team
lead.

## Files Touched

All paths start at `priority-dev/`.

| Path | Change | Slice |
|---|---|---|
| `cobuilder_kit/build_kit.mjs`, `mappings.json`, `refused_constructs.json` | New: the build, on top of `scripts/export-agent-skills.sh` | 22 |
| `team_lead_extension/priority-board.ts` | `raise_blocker` to `engineer` | 23 |
| `hosts/durable/engineer_question/` | New: the item, the wait, and your answer | 23 |
| `hosts/durable/team_lead_registry/lead_names.ts` | Reserve `engineer` | 23 |
| `core/policy_execution/evaluate.ts`, `unpressed_steer_decisions/` | The rule `lead-asked-engineer` | 23 |
| `hosts/durable/secret_sharing/team_lead_launch.{ts,sh}` | Install the kit, bind `uv`, `bd`, and `habit-hooks`, place the `uv` cache | 24 |
| `hosts/durable/team_lead_oversight/` | A read-only tool `read_skill` for each orchestrator | 24 |
| `cobuilder_kit/extensions/coach.ts` | New: the coach on the tool result event | 25 |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | The kit build may read plugin folders | 22 |

## Types & Signatures

```ts
// core/policy_execution, added to State
waitsForEngineer?: string[];   // team lead ids

// hosts/durable/engineer_question/engineer_question.ts
export function askEngineerQuestion(host: OversightHost, o: { childId: string; problem: string; tried: string; need: string }): Promise<void>;
export function answerEngineerQuestion(host: OversightHost, o: { actionHash: string; words: string }): Promise<"sent" | "refused" | "unknown">;
```

The rule:

```ts
{ id: "lead-asked-engineer", kinds: ["continue", "reply", "board-steer"], verdict: "ASK",
  when: (action, state) => state.waitsForEngineer?.includes(action.payload.childId) === true }
```

The first ASK comes before each ALLOW, so no rule of the policy file can pass it.

`raise_blocker { to: "engineer", problem, tried, need }` writes no board thread.
The host opens an item of kind `engineer-question` and marks the team lead. Your
answer goes through the team lead route as typed, after a restart of a stopped
lead. It does not go through a model. The orchestrator gets a host input that says
the item closed.

The build does these steps: copy each skill, script folder, and `shared/`.
Rewrite each plugin path. Rename each agent from `plugin:name` to `plugin-name`.
Map each tool and model name. Turn a gate or a question into `raise_blocker`.
Write a manifest with the plugin, version, and commit of each file. Fail on a
construct in `refused_constructs.json`.

The output folder is derived and Git ignores it.

## Slice Decomposition

1. **Slice 22** builds the kit and refuses known constructs.
2. **Slice 23** adds the Engineer question. It needs no kit.
3. **Slice 24** installs the kit and runs one skill to its first gate. It also
   adds `read_skill`.
4. **Slice 25** adds the coach.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 22 | `cobuilder_kit/build_kit.test.ts` | Each rename and path resolves, a refused construct fails, the manifest |
| 23 | `hosts/durable/engineer_question/*.test.ts`, `core/policy_execution/*.test.ts` | ASK for each send, your words once, a restart, a stopped lead |
| 24 | `secret_sharing/team_lead_launch_sandbox.test.ts`, a live run | The binds, no new secret, one skill to its gate |
| 25 | `cobuilder_kit/extensions/coach.test.ts` | Findings after a write, no block |

A blind pass reads the transcript of the live run of slice 24.

## Risks & Open Questions

- A team lead that asks in plain text is answered as today (question 6).
- It is not checked that `pi install` writes under `PI_CODING_AGENT_DIR`. Slice 24
  checks this first, and aborts if the kit needs a second copy by hand.
- Sub agents of a team lead have no `raise_blocker`.
- A repo with no tracker config gets the `files` adapter with a config outside the
  repo. If the tracker cannot be read, the team lead asks.
