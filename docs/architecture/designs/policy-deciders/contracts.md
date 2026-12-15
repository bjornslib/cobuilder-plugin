# Contracts: policy-deciders

Every entry is a prediction, not a check. These contracts extend the policy
and the steer gate of ADR-0053 and ADR-0054. The code lives in
`priority-dev/core/policy_execution` and `priority-dev/hosts/durable`.

## Endpoints

### The host policy file (epic E1)

```
node web_page_host.ts --store <file> --policy <file>
```

- `--policy <file>` names the policy file that the host reads. When the file
  does not exist, the host copies `core/policy_execution/priority-policy.json`
  to it once. The host never rewrites the core file.
- The host stats the file at each steer decision. It reads the file again when
  `mtime` or size changed. A file that does not parse or does not validate gives
  a policy with no file rules, so each reply gets ASK. The host logs the error,
  and the state shows `answerSwitch: "error"`.

### `GET /api/state` (epic E1, one new field)

```
Authorization: Bearer <page token>
```

The response gains `answerSwitch`: `"on"` when the verdict of
`orchestrator-reply` is ALLOW or DECIDE, `"off"` when it is ASK, `"custom"` when the rule is
absent or has another verdict, and `"error"` when the file did not load.

### `POST /api/policy` (epic E1)

```
Authorization: Bearer <page token>
body: { "answers": true | false }
```

- It sets the verdict of the rule `orchestrator-reply` to ALLOW (`true`) or ASK
  (`false`), keeps every other rule as it is, and writes the file by rename.
- It answers `200 { "answerSwitch": "on" | "off" }`. A request with no valid
  token gets `401` and changes nothing. A body with another shape gets `400`. A
  policy with no `orchestrator-reply` rule gets `409`.
- Each flip appends one line to `<policy file>.changes.jsonl`:
  `{ "time", "author": "engineer", "answers", "ruleId", "policyHash" }`.

### The decider contract (epic E2)

```
POST <decider.url>
Content-Type: application/json
Authorization: Bearer <value of the env var auth_env>     (only when auth_env is set)
```

Request body:

```json
{
  "version": 1,
  "rule_id": "orchestrator-reply-decide",
  "action": { "kind": "reply", "child_id": "tl-1", "text": "Run the tests first." },
  "reading": { "stop_kind": "turn_end", "status": "done", "priority": "P2",
               "needs_human": false, "abstain": false, "score_holds": false, "summary": "..." },
  "last_response": "<at most 2000 characters of the last response, from the end>"
}
```

Response body, one of two forms:

```json
{ "verdict": "ALLOW" }
{ "allow_probability": 0.94 }
```

- `verdict` is `ALLOW`, `ASK`, or `DENY`. Any other value is unknown and gives ASK.
- `allow_probability` is a number from 0 to 1. At or above `allow_at` it gives
  ALLOW. Under `deny_at`, when the rule has one, it gives DENY. Between the two
  it gives ASK.
- A response with both keys uses `verdict`. A response with neither gives ASK.
- The call has the rule `timeout_ms`. A timeout, a network error, a status that
  is not 2xx, a body that is not JSON, or an unknown verdict gives ASK. An unset
  `auth_env` variable gives ASK with no call.

## Data models

### A file rule with a decider (epic E2)

```json
{
  "id": "orchestrator-reply-decide",
  "kinds": ["reply"],
  "verdict": "DECIDE",
  "scope": "steer",
  "decider": { "url": "http://127.0.0.1:62610/decide", "timeout_ms": 800,
               "auth_env": "DECIDER_KEY", "allow_at": 0.9, "deny_at": 0.2 }
}
```

- `verdict: "DECIDE"` needs a `decider`. Another verdict with a `decider` is
  invalid. A file with an invalid rule does not load.
- `url` is `http` or `https`. `timeout_ms` is 1 to 10000, default 800.
  `allow_at` is above 0 and at most 1. `deny_at`, when set, is below `allow_at`.
  `auth_env` is the name of an env var, `[A-Z_][A-Z0-9_]*`. A key never
  appears in the file.
- The order of verdicts for one action is DENY, then ASK, then DECIDE, then
  ALLOW. The policy hash covers the `decider` of each rule.

### The decision of evaluate (epic E2)

`Decision` gains `decider?: DeciderRule`. For a winning DECIDE rule, `evaluate`
returns `{ verdict: "ASK", rule_id, decider }`. Unless the rule has
`"scope": "steer"`, the two ADR-0053 guards run first as if the rule were an
ALLOW. When a guard gives ASK, the decision carries the guard id and no
`decider`, because a decider cannot lift a guard.

### The gate decision and the records (epic E2)

```ts
type DeciderOutcome = { url: string; answer: "ALLOW" | "ASK" | "DENY"; detail: string; latencyMs: number };
interface GateDecision { verdict: Verdict; ruleId: string; actionHash: string; readingHash: string;
  decider?: DeciderRule;           // set by steerGate from a DECIDE rule
  decidedBy?: DeciderOutcome }     // set by the decider call
```

- `url` in an outcome has no query string and no credentials.
- `AuthorizationRecord` gains `decidedBy?: DeciderOutcome`. `AttentionItem`
  names the decider in its `reason`, such as `Decider http://127.0.0.1:62610/decide
  answered ASK in 812 ms (timeout).`
