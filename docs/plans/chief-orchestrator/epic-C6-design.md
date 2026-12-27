# Epic Technical Solution Design: C6 - Limits and rules

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C6

## Scope and Intent

You set the number of co-orchestrators and the wake cap on the page. A cost target
is optional. When you set one, the host enforces it. A Rules file that only you
write says what the chief may do alone.

It depends on C1 and C5, on `openrig-borrowings` slice 12 for the settings file,
and on slice 21 for the figures of a team lead.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `web_settings/` (openrig slice 12), Settings tab | `maxOrchestrators`, `wakeCap` | 17 |
| `cost_target/goal_spend.ts`, `cost_route.ts` | New: count and `POST /api/cost-target` | 18 |
| `engineer_channels/web_page/` | Spend and target on each goal row and on the card | 18 |
| `cost_target/stop_at_target.ts` | New: the stop and the item | 19 |
| `goal_delivery/`, `steer_delivery/`, `board_wake/`, `stuck_follow_up/`, stop handler | Ask `spendAllowed` first | 19 |
| `rules_file/rules.ts` | New: parse and decide | 20 |
| `orchestrator_start/propose_tool.ts`, `secret_sharing/engineer_grant.ts` | A rule start and its entry kind | 20 |
| `orchestrator_start/stop_orchestrator.ts`, `stuck_follow_up/` | The rules for stop and follow-up | 21 |

## Types & Signatures

`GoalRef`, `Spend`, and `spendAllowed` are in `03-program-design.md`.

```ts
// rules_file/rules.ts
export type Rule = {
  id: string; action: "start" | "stop" | "follow-up"; verdict: "ALLOW" | "ASK" | "DENY";
  repo?: string; secrets?: string[]; teamLeadModel?: string; perDay?: number; costTargetUsd?: number;
};
export function parseRules(text: string): { version: 1; rules: Rule[] };
export function decideRule(rules: Rule[], action: Rule["action"], proposal: Proposal | undefined, startedToday: number): { verdict: Rule["verdict"]; rule?: Rule };
```

**Limits.** The page setting wins, then `PRIORITY_MAX_ORCHESTRATORS`, then 5. A
lower number stops no running co-orchestrator. The wake cap is 50 by default.

**Spend.** The host adds the `UsageDoc` of the orchestrator conversation and the
`get_session_stats` cost of each team lead. It keeps the largest count of each
team lead, because a team lead can edit its session file. The page lists what it
does not count: the stop reader, the inspector, and a decider.

**Stop at the target.** `spendAllowed` is false when the count reaches the target,
or when a conversation has tokens and no price (question 3). Then the host:

1. Aborts the running turn of the orchestrator.
2. Calls `stop(childId)` for each of its team leads.
3. Starts no team lead, sends no steer, admits no stop and no board wake.
4. Opens one item of kind `cost-target` with Raise and Stop.

Your message to that orchestrator is refused with the reason until you raise or
clear the target. After a raise, the host sends one fixed input: check each team
lead. A target on one team lead of the chief stops that team lead only.

**Rules.** The file is `<store>.rules.json`. The first `DENY` wins, then `ASK`. A
start or a stop with no rule gives `ASK`. A follow-up with no rule is sent. A
file that does not load allows nothing, and the page says why.

A start rule fits when the repo is equal and each proposed secret is in the rule.
The co-orchestrator then gets the repo and secrets of the rule. The host writes
the start message as `priority.rule_start`, and the grant check accepts that entry
kind as a start message. Openrig slice 4 already requires `--sandbox` for a host
with team leads.

## Slice Decomposition

1. **Slice 17** adds the two settings and the refused start.
2. **Slice 18** adds the target and the count. Nothing stops yet. The page says
   "Not enforced yet".
3. **Slice 19** enforces the target.
4. **Slice 20** adds the start rules.
5. **Slice 21** adds the stop and follow-up rules.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 17 | `web_settings/` tests, `orchestrator_start/confirm_start.test.ts` | The order of the three sources, a refused start |
| 18 | `cost_target/goal_spend.test.ts`, `web_gateway.test.ts` | Each source, the largest count, an unknown price |
| 19 | `cost_target/stop_at_target.test.ts` | Each path asks first, a restart keeps the stop, a goal with no target runs |
| 20 | `rules_file/rules.test.ts`, `secret_sharing/engineer_grant.test.ts` | Order, per day, only the rule names, no model can place the entry |
| 21 | `orchestrator_start/stop_orchestrator.test.ts` | Ask with no rule, deny, a broken file |

## Risks & Open Questions

- A goal can pass its target by one turn of each running agent.
- A team lead can forge its own figures downward before the host first reads
  them. The count is not proof of cost.
- No one reads the goal of a rule start. You accept that when you write the rule.
- A team lead on the host machine must not reach the Rules file or the store.
  Slice 20 checks the sandbox binds.
- `openrig-borrowings` leaves the limit field to this epic. `settingsOf` refuses
  an unknown field, so slice 17 adds it there.
