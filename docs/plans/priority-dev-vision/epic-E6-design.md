# Epic Technical Solution Design: E6 — Orchestrator

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E6

## Scope and Intent

The orchestrator weighs the D1 proposal in each Reading and decides. It
steers through the gated tool or lets the gate open an attention item. A
notifier sends each item at its level. The authorization record holds
`followsD1`, so the run log shows how often the orchestrator followed D1.

## Files Touched

- `priority-dev/hosts/durable/orchestrator_judgement/`
  - `orchestrator_instructions.md`
  - `d1_proposal_view.ts`
  - `d1_proposal_view.test.ts`
  - `decision_run_log.ts`
  - `decision_run_log.test.ts`
  - `fixtures/stops/`
- `priority-dev/hosts/durable/attention_notification/`
  - `attention_item.ts`
  - `attention_item.test.ts`
  - `attention_level.ts`
  - `attention_notifier.ts`
  - `attention_notifier.test.ts`
- `priority-dev/hosts/durable/team_lead_sandbox/` (slice 26): `sandbox_argv.ts`, `team_lead_agent_dir.ts`, and their tests; the launch script of `secret_sharing/` calls it

## Types & Signatures

```ts
interface AttentionItem { childId: string; level: "N0" | "N1" | "N2"; verdict: "ASK" | "DENY";
  ruleId: string; actionHash: string; readingHash: string }
openAttention(d: GateDecision, childId: string, deps: { harness: Harness; state(): OrchestratorState }): Promise<AttentionItem | null>;   // null when the action hash has an item (slice 12: deps added)
closeAttention(harness: Harness, actionHash: string): Promise<void>;   // slice 12
attentionOnBlocked(deps: { harness; state(); notifier: Notifier }): SteerDeps["onBlocked"];   // slice 12: the steer tool's onBlocked seam
interface Notifier { send(item: AttentionItem): Promise<void> }
runLog(): { closedByOrchestrator: number; sentToEngineer: number; followedD1: number }
// Slice 26: the team lead runs in a bubblewrap sandbox on its machine, with every Pi tool and the sub-agent extension.
sandboxArgv(o: { workDir: string; sessionDir: string; agentDir: string; readOnly: string[]; inner: string[] }): string[];   // bwrap: workDir and sessionDir read-write, readOnly paths and the system read-only, nothing else
```

Store contract, fixed by slice 3 (2026-12-12): each attention item is a session-scope Durable document of kind `priority.attention_item`, keyed by `actionHash`. Closing an item retires the document. The waiting-work report lists every attention document that is not retired.

Level rule, slice 12 reading (2026-12-13, for the engineer to confirm): `schemas.md` section 7 maps attention classes 0, 1, and 2/3 to N0, N1, and N2. The slice reads the newest Reading's priority as the class: P1 gives N0, P2 gives N1, P3 gives N2, and no priority or no Reading gives N2. Open: a failed send leaves the item open, and a repeat of its action hash opens nothing, so no retry sends it again. A later slice adds a re-send of open items.

## Slice Decomposition

1. Slice 12, The orchestrator notifies. Needs slice 9.
2. Slice 13, The orchestrator answers. Needs slices 11 and 12.
3. Slice 22, A goal reaches success. Needs slices 13 and 16. Added on 2026-12-15.
4. Slice 26, A team lead with every tool in its own folder. Needs slices 22 and 24. Added on 2026-12-17. The engineer asked that a team lead has full tool access, can start its own sub agents, and can read, write, or run nothing outside its folder. A live steer showed the gap: asked to start a sub agent, the team lead said that its tools are only read, bash, edit, and write.
   - Decision, 2026-12-17 (the engineer): no shared folder. Each team lead gets its own folders on its machine, `<jobsRoot>/<childId>/work` (the workspace and its cwd) and `<jobsRoot>/<childId>/session` (its session file and its copy of the agent folder). No team lead sees the folders of another.
   - The narrowed launch of slice 24 starts the team lead inside `bwrap` (bubblewrap, present on the studio). Its own work and session folders are read-write. The system folders, node, and the Pi install are read-only, and the root is remounted read-only. The home folder, the `.env`, the vault, and every other team lead's folders are not in the sandbox. The network stays open, because the model calls need it.
   - The team lead gets every built-in Pi tool (read, bash, edit, write, grep, find, ls) and the agent folder's packages, first `@tintinweb/pi-subagents`. A sub agent runs as a child process inside the same sandbox, with the same environment.
   - The agent folder (`PI_CODING_AGENT_DIR`) holds the settings, the packages, and the model config for team leads, apart from the engineer's own Pi folder. Pi writes lock files in it, so each team lead gets its own copy of the template folder. The secrets of slice 24 still reach only the named team lead.

Decision, 2026-12-15 (the engineer): the orchestrator answers the team lead on his behalf. A file rule turns this on and off. The goal is that the engineer gives the orchestrator a goal, and the orchestrator steers the team lead to success with little or no help from him. Before this, no rule of the policy allowed a `reply`, so every steer that the orchestrator wrote needed a press.

- `priority-policy.json` gets one rule: `{ "id": "orchestrator-reply", "kinds": ["reply"], "verdict": "ALLOW", "scope": "steer" }`. A file rule with `"scope": "steer"` applies to a steer of the orchestrator, and the other file rules apply to every other action, as before. A change of the verdict to `ASK` sends each reply to the engineer again. Removing the rule has the same effect.
- The DENY rules `unknown-team-lead`, `stale-reading`, and `steer-too-long` still apply to a reply. `needs-human-or-abstain` applies to `continue` only. A stop that asks for a person is the stop where the orchestrator answers for the engineer.
- The two ADR-0053 guards of `evaluate` (a question stop, and `score_holds`) do not turn an ALLOW of a `"scope": "steer"` file rule into ASK. These guards protect an answer that D1 proposed. A reply of the orchestrator rests on its own judgement and on the file rule.
- The orchestrator escalates in the slice 20 form ("Escalate: ask the engineer for …"), as a message to the engineer.
- Slice 22 gives the orchestrator `start_team_lead` with a task, so a goal from the web page starts the work.

## Test Plan

- Slice 12: one item for each action hash, one send, and the level from the Reading priority.
- Slice 13: a replay of the fixed stops counts the closed stops, the sent stops, and `followsD1`. Tests of `evaluate` pin the file rule: ALLOW for a reply on a question stop with `needs_human`, ASK when its verdict is `ASK`, and the three DENY rules still win.
- Slice 22: a host test with a scripted model starts a team lead from a goal. A live run on the studio gives the run log.
- Slice 26: tests pin the `bwrap` argv (the read-write and read-only binds, no home folder, no `.env`, no vault, the tools and the agent folder for pi) and that the launch script runs pi through it. A live run on the studio: a goal asks the team lead to start a sub agent that writes a file in the workspace, and to try to read `~/priority-dev-vision/.env` and write a file outside its folder. The sub agent's file exists, and both escapes fail.

## Risks & Open Questions

- The level rule (N0 to N2) comes from ADR-0053. The engineer may change it after E8.
- Decided on 2026-12-15 (see the decision above): a rule of the policy file allows a `reply` of the orchestrator. The orchestrator answer score does not gate it. The engineer turns the rule off in the file.
- A reply that passes the gate has no check of its content beyond the orchestrator's own judgement. The tuned instructions tell it to escalate a fact that only the engineer holds. The run log of slice 22 shows how often it answered and how often it escalated.
- Slice 26: the sandbox confines the file system, not the network. A team lead can still send what it reads in its folder to any host. A sub agent's model calls use the same model key.
