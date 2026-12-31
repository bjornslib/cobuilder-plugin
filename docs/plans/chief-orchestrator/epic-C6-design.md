# Epic Technical Solution Design: C6 - Limits and rules

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C6

**Other program.** Slices 20 and 21 are built as `ensemble-shapes` slices 5 and 6 (S2), before
C1 (ADR-0067). The text here on spend and on the stop at the target is their design. Slice 23
holds outside a goal of the engineer only. Inside one, `ensemble-shapes` slice 19 (S6) applies.

## Scope and Intent

You can set a number of co-orchestrators in the shared config file,
also from the Settings tab. A cost target is optional. When you set one, the host
enforces it. A Rules file that only you
write says what the chief may do alone.

It depends on C1 and C5, on `openrig-borrowings` slice 17 for the config file,
and on slice 26 of that program for the figures of a team lead.

## Files Touched

All paths start at `priority-dev/hosts/durable/`, unless they start with
`priority-dev/`.

| Path | Change | Slice |
|---|---|---|
| `host_config/` of `openrig-borrowings` slice 17, and its Settings tab | `limits.max_orchestrators` | 19 |
| `cost_target/goal_spend.ts`, `cost_route.ts` | New: count and `POST /api/cost-target` | 20 |
| `engineer_channels/web_page/` | Spend and target on each goal row and on the card | 20 |
| `cost_target/stop_at_target.ts` | New: the stop and the item | 21 |
| `goal_delivery/`, `steer_delivery/`, `board_wake/`, `engineer_channels/engineer_press.ts`, `team_lead_registry/restart_team_lead_tool.ts`, `stuck_follow_up/`, stop handler | Ask `spendAllowed` first | 21 |
| `rules_file/rules.ts` | New: parse and decide | 22 |
| `orchestrator_start/propose_tool.ts`, `secret_sharing/engineer_grant.ts` | A rule start and its entry kind | 22 |
| `orchestrator_start/stop_orchestrator.ts`, `stuck_follow_up/` | The rules for stop and follow-up | 23 |
| `priority-dev/agents/chief_part.md` | Names `stop_orchestrator` | 23 |

## Types & Signatures

`GoalRef`, `Spend`, and `spendAllowed` are in `03-program-design.md`.

```ts
// host_config/config_file.ts, added to HostConfig
limits?: { maxOrchestrators?: number }; // YAML: max_orchestrators

// rules_file/rules.ts
export type Rule = {
  id: string; action: "start" | "stop" | "follow-up"; verdict: "ALLOW" | "ASK" | "DENY";
  repo?: string; secrets?: string[]; orchestratorModel?: string; teamLeadModel?: string;
  perDay?: number; costTargetUsd?: number;
};
export function parseRules(text: string): { version: 1; rules: Rule[] };
export function decideRule(rules: Rule[], action: Rule["action"], proposal: Proposal | undefined, startedToday: number): { verdict: Rule["verdict"]; rule?: Rule };
```

**Limit.** The value in the config file wins. With no
`limits.max_orchestrators`, `PRIORITY_MAX_ORCHESTRATORS` applies. With neither, the
host has no limit. A lower number stops no running
co-orchestrator. The schema of the file
is closed, so slice 19 adds `limits` to it. The tab shows where each value comes
from. It keeps the comments of the file, and it refuses a save over a changed
file.

**Spend.** The host adds the `UsageDoc` of the orchestrator conversation and the
`stats(childId)` cost of each team lead. Slice 26 of `openrig-borrowings` gives
that call, through the coding harness adapter. The host keeps the largest count of each team lead, because
a team lead can edit its session file. The page lists what it does not count: the
stop reader, the inspector, and a decider.

**Stop at the target.** `spendAllowed` is false when the count reaches the target,
or when a conversation has tokens and no price Then the host:

1. Aborts the running turn of the orchestrator.
2. Calls `stop(childId)` for each of its team leads.
3. Starts and restarts no team lead. It sends no steer, and it admits no stop and
   no board wake. This also covers an Allow press and `restart_team_lead`.
4. Opens one item of kind `cost-target` with Raise and Stop.

Your message to that orchestrator is refused with the reason until you raise or
clear the target. A target on one team lead of the chief stops that team lead only.

Raise takes an amount above 0. An amount at or under the spend keeps the goal stopped
and the item open. After a raise above the spend, or a clear, the host closes the item
and sends one fixed input. It is a host input, not your input, as the follow-up is.
Its text is `Your cost target changed. Check each team lead.` For a team lead of the
chief it goes to the chief: `The cost target of team lead <childId> changed. Check it.`

Stop for a co-orchestrator is the stop of slice 6. Stop for a team lead of the chief
does the same for that lead only. It calls `stop(childId)`, sets `noRestart`, and
closes its items as `withdrawn`.

**Rules.** The file is `<store>.rules.json`. The first `DENY` wins, then `ASK`. A
start or a stop with no rule gives `ASK`. A follow-up with no rule is sent. A
file that does not load allows nothing, and the page says why.

A fitting `DENY` start rule refuses the proposal. The tool answers with the rule id
and the reason, and no card shows. `ASK`, or no fitting rule, shows a card. The same
fit applies to each verdict. So a proposal with one more secret than a `DENY` rule
holds does not fit it, and shows a card.

A start rule fits when the repo is equal and the rule holds each secret of the
proposal.
The co-orchestrator then gets the repo, secrets, and models of the rule, with the
default for a model that the rule lacks. When the shared list is not empty, the repo must be in it. The host writes
the start message as `priority.rule_start`, and the grant check accepts that entry
kind as a start message. `openrig-borrowings` slice 9 already requires `--sandbox`
for a host with team leads.

## Slice Decomposition

1. **Slice 19** adds the two limits to the config file and the refused start.
2. **Slice 20** adds the target and the count. Nothing stops yet. The page says
   "Not enforced yet".
3. **Slice 21** enforces the target.
4. **Slice 22** adds the start rules.
5. **Slice 23** adds the stop and follow-up rules, and the tool
   `stop_orchestrator` of the chief.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 19 | The config file tests, `orchestrator_start/confirm_start.test.ts` | The order of the sources, an unknown field, a second host with a copy, a refused start |
| 20 | `cost_target/goal_spend.test.ts`, `web_gateway.test.ts` | Each source, the largest count, an unknown price |
| 21 | `cost_target/stop_at_target.test.ts` | Each path asks first, a restart keeps the stop, a goal with no target runs |
| 22 | `rules_file/rules.test.ts`, `secret_sharing/engineer_grant.test.ts` | Order, per day, only the rule names, no model can place the entry |
| 23 | `orchestrator_start/stop_orchestrator.test.ts` | Ask with no rule, deny, a broken file, the chief prompt tools |

## Risks & Open Questions

- A goal can pass its target by one turn of each running agent.
- A studio stop can lose the last count. The next read of the session file
  restores a team lead count, and a lost orchestrator turn may not count.
- A team lead can forge its own figures downward before the host first reads
  them. The count is not proof of cost.
- No one reads the goal of a rule start. You accept that when you write the rule.
- The Rules file holds secret names, so it is not part of the shared config file.
- A team lead on the host machine must not reach the Rules file or the store. The
  sandbox binds its job folders only. Slice 22 checks the binds.
- A value in the config file wins over a variable. To let one host differ, leave
  the value out of its copy.
