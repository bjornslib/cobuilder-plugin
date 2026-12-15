# Program Design: policy-deciders

Grounded in `docs/architecture/designs/policy-deciders/contracts.md` and
ADR-0055. The package layout rules of `priority-dev-vision` apply
(`docs/plans/priority-dev-vision/03-program-design.md`, Package layout). Each
signature is a prediction that a slice can change.

## Package layout

- `priority-dev/core/policy_execution/` keeps `evaluate.ts` and `priority_policy.ts`, and gets `policy_file.ts`. It holds four code files, and the JSON file.
- `priority-dev/hosts/durable/policy_source/` is new. It names what it gives: the current policy and the answer switch.
- `priority-dev/hosts/durable/decider_call/` is new. It names what it gives: an answer of a decider.
- `priority-dev/probes/reference_decider/` is a new workspace. A probe folder names what it measures and holds its record.
- No package name holds a verb, and no file is named `utils`, `helpers`, `types`, `common`, or `config`.

### E1: Answer switch

- `priority-dev/hosts/durable/policy_source/`
  - `policy_source.ts`
  - `policy_source.test.ts`
  - `answer_switch.ts`
  - `answer_switch.test.ts`
  - `policy_change_log.ts`
  - `policy_change_log.test.ts`
- `priority-dev/hosts/durable/steer_gate/steer_gate.ts` (takes the current policy as a third argument)
- `priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts` (option `policy`, gives `steerGate` the current policy)
- `priority-dev/hosts/durable/engineer_channels/`
  - `web_gateway.ts` (`POST /api/policy`)
  - `web_page_state.ts` (`answerSwitch`)
  - `web_page_host.ts` (option `--policy`)
  - `web_page/` (the switch in the header)

### E2: HTTP decider rule

- `priority-dev/core/policy_execution/`
  - `policy_file.ts`
  - `policy_file.test.ts`
  - `evaluate.ts` (order DENY, ASK, DECIDE, ALLOW, and the `decider` field)
  - `priority_policy.ts` (builds from a parsed file)
- `priority-dev/hosts/durable/decider_call/`
  - `steer_decider.ts` (the port file that the steer tool imports)
  - `decider_call.ts`
  - `decider_call.test.ts`
  - `decider_answer.ts`
  - `decider_answer.test.ts`
  - `decider_request.ts`
- `priority-dev/hosts/durable/steer_delivery/` (`steer_team_lead_tool.ts` resolves a decider field, `authorization_record.ts` gets `decidedBy`)
- `priority-dev/hosts/durable/attention_notification/attention_item.ts` (the reason names the decider)
- `priority-dev/hosts/durable/test_support/fake_decider.ts`
- `priority-dev/hosts/pi/core/` and `priority-dev/hosts/claude-code/core/` (written by `npm run sync-core`)

### E3: Reference decider

- `priority-dev/probes/reference_decider/`
  - `package.json`
  - `decider_server.ts`
  - `decider_server.test.ts`
  - `decider_model.ts`
  - `decider_prompt.md`
  - `run.md`
  - `decider-record.md`

## Types & signatures

```ts
// core/policy_execution
type DeciderRule = { url: string; timeout_ms: number; auth_env?: string; allow_at: number; deny_at?: number };
type FileRule = { id: string; kinds: string[]; verdict: "ALLOW" | "ASK" | "DENY" | "DECIDE"; scope?: "steer"; decider?: DeciderRule };
type PolicyFile = { version: 1; rules: FileRule[] };
function parsePolicyFile(text: string): PolicyFile;        // throws PolicyFileError(ruleId, reason)
function buildPolicy(file: PolicyFile): Policy;            // the unpressed steer rules, then the file rules
type Decision = { verdict: Verdict; rule_id: string; policy_hash: string; action_hash: string; state_digest: string; decider?: DeciderRule };
function evaluate(action: Action, state: State, policy?: Policy): Decision;   // pure and sync, as before

// hosts/durable/policy_source
type AnswerSwitch = "on" | "off" | "custom" | "error";
interface PolicySource {
  current(): Policy;                                   // stats the file, reads it again when mtime or size changed
  answerSwitch(): { state: AnswerSwitch; error?: string };
  setAnswers(answers: boolean, author: "engineer"): Promise<AnswerSwitch>;   // rewrites by rename, then appends the log line
}
function openPolicySource(o: { file: string; defaultFile: string; now(): number; log?(message: string): void }): PolicySource;
type PolicyChange = { time: string; author: "engineer"; answers: boolean; ruleId: "orchestrator-reply"; policyHash: string };

// hosts/durable/steer_gate
function steerGate(call: SteerCall, state: OrchestratorState, policy?: Policy): GateDecision;   // GateDecision gains decider?: DeciderRule

// hosts/durable/decider_call
type DeciderRequest = { version: 1; rule_id: string; action: { kind: string; child_id: string; text: string };
  reading: { stop_kind?: string; status: string | null; priority: string | null; needs_human: boolean; abstain: boolean; score_holds: boolean; summary: string };
  last_response: string };
type DeciderOutcome = { url: string; answer: "ALLOW" | "ASK" | "DENY"; detail: string; latencyMs: number };
type DeciderDeps = { fetch: typeof fetch; env: Record<string, string | undefined>; now(): number };
function askDecider(rule: DeciderRule, request: DeciderRequest, deps: DeciderDeps): Promise<DeciderOutcome>;   // never throws, never returns ALLOW on a failure
function answerOf(body: unknown, rule: DeciderRule): { answer: "ALLOW" | "ASK" | "DENY"; detail: string };
function resolveDecider(decision: GateDecision, call: SteerCall, newest: ChildReading | undefined, deps: DeciderDeps): Promise<GateDecision>;   // sets verdict and decidedBy

// hosts/durable/steer_delivery
// SteerDeps gains decider?: Pick<DeciderDeps, "fetch" | "env">. AuthorizationRecord gains decidedBy?: DeciderOutcome.
```

## Call stack

A reply under a decider rule:

```
steer_team_lead_tool.ts steerTeamLead(call)
  -> steer_gate.ts steerGate(call, state, source.current())
     -> evaluate.ts evaluate()  verdict ASK, rule_id, decider
  -> steer_decider.ts resolveDecider(decision, call, newest, deps)
     -> decider_call.ts askDecider()  one POST with a timeout
     -> decider_answer.ts answerOf()  ALLOW | ASK | DENY, each failure ASK
  ALLOW -> authorization_record.ts write (ruleId, decidedBy)
        -> readingHash check -> steer_sent_once.ts -> route.steer()
  ASK | DENY -> attention_item.ts open item, reason names the decider
```

The switch:

```
web_gateway.ts POST /api/policy  (page token)
  -> answer_switch.ts setAnswers(answers, "engineer")
     -> policy_source.ts rewrite the file by rename
     -> policy_change_log.ts append one line
  -> 200 { answerSwitch }
```

## Interaction note (extends the Gate 2b page)

This note adds one control to the page that the engineer approved at Gate 2b of
`priority-dev-vision`. It is not a new interaction design. The mockup and the
approved states stay as they are.

- **Where:** the header (40 px), at the right end, after the "need you" pill. It is a switch with the label "Orchestrator answers for me".
- **States:** `on` (the verdict is ALLOW or DECIDE), `off` (ASK), `custom` (no `orchestrator-reply` rule, or another verdict), and `error` (the file did not load). `custom` and `error` show the switch disabled, with a short reason in a tooltip and in the accessible name: "The policy file has no orchestrator-reply rule. Edit the file." and "The policy file does not load. Each reply asks you." `error` uses the colour role `status-error`.
- **Behavior:** a click or Space sends `POST /api/policy`. The switch waits for the response and does not change before it. While it waits, the switch is disabled. On `401` or any error, the switch keeps its state and shows "The host refused the change." for four seconds. The page reads `answerSwitch` from `GET /api/state` at each refresh, so a hand edit shows within one refresh.
- **Colour roles:** `on` uses `status-ok`. `off` uses `muted-foreground`. No new role.
- **Accessibility:** `role="switch"`, `aria-checked`, a visible focus ring (`ring`), and the same keyboard order as the other header controls.
- **Mobile (under 768 px):** the switch moves to the first line of the tab bar.

## Test plan

- `core/policy_execution/policy_file.test.ts`: a valid DECIDE rule loads. A DECIDE rule with no decider, a decider on another verdict, a bad URL, a bad `timeout_ms`, an `allow_at` out of range, a `deny_at` at or above `allow_at`, and a bad `auth_env` name each fail with the rule id.
- `core/policy_execution/evaluate.test.ts`: a DECIDE rule gives ASK with the decider field. The order DENY, ASK, DECIDE, ALLOW holds. A guard that gives ASK leaves no decider field. A steer-scope DECIDE rule skips the guards. The policy hash changes with the decider.
- `policy_source/policy_source.test.ts`: the default copy is written once, a hand edit changes the verdict at the next decision, and a file that does not parse gives a policy with no file rules and `error`.
- `policy_source/answer_switch.test.ts`: `setAnswers` changes only the verdict of `orchestrator-reply`, writes by rename, and appends one log line. A policy with no such rule fails with `custom`.
- `engineer_channels/web_gateway.test.ts`: `POST /api/policy` with and without a token, a bad body, and the `answerSwitch` field.
- `decider_call/decider_call.test.ts` and `decider_answer.test.ts`: each answer form, `allow_at` and `deny_at`, and each failure (timeout, network error, non-2xx, bad JSON, unknown verdict, unset `auth_env`) gives ASK. No key in an outcome.
- `steer_delivery/steer_team_lead_tool.test.ts`: ALLOW from the decider sends once and names the decider in the record. DENY and each failure send nothing and open an item.
- `reference_decider/decider_server.test.ts`: the contract against `askDecider`, with a stub model.
- Pi and Claude Code: `vendored_copy.test.ts` and the two host suites pass with no assertion changed.

## Least confident decisions

1. The rule `orchestrator-reply` and the `"scope": "steer"` field come from slice 13 of `priority-dev-vision`, which is in flight. Slice 1 follows the code as slice 13 leaves it.
2. A decider that returns ALLOW for a steer-scope rule skips the two ADR-0053 guards. A non-steer DECIDE rule runs them before the call. The engineer may want the guards after the call too.
3. The 800 ms default timeout may be short for an Ollama Cloud model. Slice 6 measures the latency and records it.
4. A stat at each decision is cheap, but a policy file on a slow network folder could add latency.
5. The switch covers `reply` only. `continue` keeps its own rules.
