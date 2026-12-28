# Epic Technical Solution Design: C7 - CoBuilder kit

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C7

## Scope and Intent

A build step makes one Pi package, the CoBuilder kit, from the four plugins of the
umbrella (ADR-0062). A gate or a question of a skill raises an Engineer question,
and no model answers it. The plugins stay the one source.

The kit is for the Pi adapter. It goes into the Pi agent template, and the studio
deploy script of board slice 35 carries it. A second coding harness needs its own
kit.

Board E8 gives the tool `raise_blocker {to?, problem, tried, need}` and the team
lead prompt. This epic adds the value `engineer` for `to`. It adds no second tool.

Today the rule `orchestrator-reply` lets a model answer a team lead stop, also a
question. A rule of the policy with the verdict ASK stops that for a waiting team
lead.

## Files Touched

All paths start at `priority-dev/`.

| Path | Change | Slice |
|---|---|---|
| `cobuilder_kit/build_kit.mjs`, `mappings.json`, `refused_constructs.json` | New: the build, on top of `scripts/export-agent-skills.sh` | 24 |
| `docs/architecture/contexts/priority-dev/boundary.yaml` | The kit build may read plugin folders | 24 |
| `team_lead_extension/priority-board.ts` | `raise_blocker` takes `engineer` | 25 |
| `agents/team_lead.md` | Says when to ask the engineer | 25 |
| `hosts/durable/team_lead_board/`, `engineer_question/` (new) | No thread for `engineer`. The item, the wait, and your answer | 25 |
| `core/policy_execution/evaluate.ts`, `unpressed_steer_decisions/` | The rule `lead-asked-engineer` | 25 |
| `hosts/durable/keep_awake/` (board E9) | An Engineer question counts as a wait | 25 |
| `hosts/durable/engineer_channels/web_gateway.ts`, `engineer_press.ts`, `web_page/inbox_pane.js`, `page_style.css` | An answer to an Engineer question goes to the team lead | 25 |
| `hosts/durable/engineer_channels/telegram_channel.ts`, `telegram_gateway.ts` | The same route for `#N` | 25 |
| `tools/machines/lightning_studio/deploy.sh` (built by board slice 35) | Build the kit, replace it in the agent template, and install it there | 26 |
| `tools/machines/lightning_studio/host.sh` | `--sandbox-ro` for `uv`, `bd`, and `habit-hooks` | 26 |
| `hosts/durable/secret_sharing/team_lead_launch.{ts,sh}` | Binds `<jobsRoot>/<childId>/cache` for that lead only, and points `uv` at it | 26 |
| `agents/orchestrator.md`, `hosts/durable/team_lead_oversight/` | A read-only tool `read_skill` for each orchestrator | 26 |
| `cobuilder_kit/build_kit.mjs`, `mappings.json` | A `files` tracker config in the kit, and the rule that uses it | 26 |
| `cobuilder_kit/extensions/coach.ts` | New: the coach on the tool result event | 27 |

The record that forbids a `plugins/` path for this folder is the `priority-dev`
context, not `cobuilder-priority`.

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
The host opens an item of kind `engineer-question` and marks the team lead. No
team lead or orchestrator may have the name `engineer`. Your answer goes through
the team lead route as typed. A stopped lead starts first, as board slice 36 does
for a press. The answer does not go through a model. The orchestrator that owns
the lead gets a host input that says the item closed.

The build does these steps: copy each skill, script folder, and `shared/`.
Rewrite each plugin path to a path from the file that holds it. Rename each agent
from `plugin:name` to `plugin-name`. Map each tool and model name. Turn a gate or
a question into `raise_blocker` with `to: engineer`. Write a manifest with the
plugin, version, and commit of each file. Fail on a construct in
`refused_constructs.json`.

The output folder is derived and Git ignores it.

**Install.** `deploy.sh` builds the kit on the machine that deploys, because it
sends `priority-dev` only. On the studio, it replaces the kit folder in the agent
template and installs it there by a relative path, before the host starts. Pi loads a local package from its path
without a copy. The launch copies the template into the agent folder of each new
lead, so the kit and its path go with it. A lead that exists keeps its old kit.
The host already takes `--sandbox-ro`, so `uv`, `bd`, and `habit-hooks` need no
new bind code, only flags in `host.sh`.

**Tracker fallback** (ADR-0062). The kit ships one config outside the repo, with
`adapter: files` and `plans_dir: docs/plans`. A relative path resolves against the
repo (`shared/tracker_port/config.py`). In a repo with no `.cobuilder/tracker.yaml`,
the skill calls `tracker.py --config` with that file. The `files` adapter reads and
refuses every write (`shared/tracker_port/files.py`). On a refused write, or a read
that fails, the team lead asks you, and edits no status file.

**The `uv` cache.** Each team lead gets `<jobsRoot>/<childId>/cache` for the `uv`
cache and the Python that `uv` installs. The launch binds it for that lead only.
No two jobs share a cache, so one job cannot plant code that another one runs. Each
job so downloads its own copy.

## Slice Decomposition

1. **Slice 24** builds the kit and refuses known constructs.
2. **Slice 25** adds the Engineer question. It needs no kit.
3. **Slice 26** puts the kit in the agent template, deploys it, and runs one skill
   to its first gate. It also adds `read_skill` and the tracker fallback.
4. **Slice 27** adds the coach.

## Test Plan

The command for slices 24 and 27 is `cd priority-dev && npx vitest run cobuilder_kit`.
`cobuilder_kit` is no workspace, so `npm test` does not run it.

| Slice | Test files | What they assert |
|---|---|---|
| 24 | `cobuilder_kit/build_kit.test.ts` | Each rename and path resolves, also from a copy of the folder. A refused construct fails. The manifest |
| 25 | `hosts/durable/engineer_question/*.test.ts`, `core/policy_execution/*.test.ts`, a live run | ASK for each send, your words once, a restart, a stopped lead, no thread |
| 26 | `secret_sharing/team_lead_launch_sandbox.test.ts`, a deploy test with a fake machine, a live run | The binds, no new secret, one skill to its gate. A file that lead A writes in its cache is not in the sandbox of lead B. A repo with no tracker config reads its plans and gets no file |
| 27 | `cobuilder_kit/extensions/coach.test.ts`, a live run | Findings after a write, no block |

A blind pass reads the transcript of the live run of slice 26.

## Risks & Open Questions

- A team lead that asks in plain text is answered as today. You accepted this.
- The local install rule comes from the Pi 1.10.0 documents. No install ran.
- A studio stop removes `node_modules` folders. The kit holds none. Board
  slice 36 copies the packages of the template again after a studio stop.
- Sub agents of a team lead have no `raise_blocker`.
- A repo with no tracker config gets the `files` adapter with a config outside the
  repo. If the tracker cannot be read, the team lead asks.
