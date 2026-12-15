---
# --- doc-gardener required frontmatter ---
title: "ADR-0055 — A policy rule can ask an HTTP decider, and one switch turns orchestrator answers on and off"
status: active
type: architecture
last_verified: 2026-12-15
owner: bjornslib
# --- 42010 decision-record index (schema: references/decision-records.md §2) ---
id: ADR-0055
name: "A policy rule can ask an HTTP decider, and one switch turns orchestrator answers on and off"
state: decided
groups: [workflow]
approved_by: ""
problem: "The engineer wants the orchestrator to answer team leads for him. Today he cannot turn that on or off without a hand edit of a file. Each answer also passes only fixed rules. A rule cannot ask a faster, calibrated model whether an answer is safe."
decision: "The policy file is the one control. The host reads its own copy of the file again when its mtime changes, and a switch on the web page sets the verdict of the rule orchestrator-reply to ALLOW or ASK. A file rule may use the verdict DECIDE with a decider: an HTTP endpoint that returns ALLOW, ASK, or DENY. evaluate stays pure and sync, and it returns ASK with a decider field for such a rule. An async layer in the steer gate of the Durable host calls the decider, and every failure gives ASK. This extends ADR-0054 and keeps ADR-0053."
alternatives:
  - { option: "A decider call inside evaluate, so the core becomes async", rejected_because: "The Pi and Claude Code hosts and every sync caller share the core (ADR-0053). evaluate must stay pure and sync. The call belongs in the host." }
  - { option: "A decider that may return ALLOW when the call fails", rejected_because: "A failed call proves nothing about the answer. Every failure gives ASK, so the engineer is asked and nothing is sent without a rule or a person." }
  - { option: "A hard-coded host flag or environment variable for the switch", rejected_because: "The engineer wants the policy text file as the control. A flag hides the state from the file and needs a restart." }
  - { option: "The switch rewrites priority-policy.json in the package source", rejected_because: "A flip would change tracked package source and affect every checkout. The host reads a copy that it owns, and the core file stays the default." }
  - { option: "Run a System One model now (TypeSafe Jev, Cloudflare Clef, or spark-s1)", rejected_because: "The engineer deferred it. The architecture supports the call through a model-neutral HTTP contract, and a reference decider stands in for the model." }
  - { option: "The decider URL and key in host options, outside the rule", rejected_because: "The policy hash would not cover the decider, and the policy text would not show which rules ask one. The rule holds the URL, and auth_env names the key." }
  - { option: "A decider tool that the orchestrator calls before it steers", rejected_because: "The orchestrator would choose whether to ask. The gate must decide each steer, as ADR-0054 states." }
  - { option: "A file watcher for the policy reload", rejected_because: "A rename edit or a network folder can miss a watch event. A stat of the file at each decision costs one syscall and cannot miss." }
forces:
  - "evaluate is pure and sync, and the Pi and Claude Code hosts hold committed copies of core/policy_execution (ADR-0053)."
  - "Only the steer gate may allow a steer that no person pressed, and a press never calls evaluate (ADR-0054)."
  - "The engineer wants the policy text file as the control, and wants to call an external decision model later."
  - "A System One model answers in 50 to 500 ms with a calibrated probability or JSON. None runs yet."
  - "The host is the one writer of its store, and its web page already holds a page token (ADR-0054)."
related_decisions:
  - { type: is-related-to, target: ADR-0054 }
  - { type: is-related-to, target: ADR-0053 }
  - { type: is-related-to, target: ADR-0045 }
related_concerns: []
history:
  - { state: decided, date: 2026-12-15, note: "Drafted by design mode for the policy-deciders design. The engineer asked for an on and off button for orchestrator answers and for a policy rule that can call an external decision model, and he delegated the interview and the gates to the agent. He deferred running a System One model." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/core/policy_execution, priority-dev/hosts/durable/policy_source, priority-dev/hosts/durable/decider_call, priority-dev/hosts/durable/steer_gate, priority-dev/hosts/durable/steer_delivery, priority-dev/hosts/durable/engineer_channels, priority-dev/probes/reference_decider]
  rule: "evaluate never calls a network. A rule with a decider gives ASK plus a decider field, and only the steer gate of a host asks the decider. Every failure of a decider gives ASK, and the policy file is the one control of orchestrator answers."
delivers:
  capability: "The engineer turns orchestrator answers on and off with one button, and a policy rule can ask an HTTP decider for ALLOW, ASK, or DENY."
  benefit: "The engineer decides how much the orchestrator answers for him, and a faster model can later judge each answer, with no change to the pure policy core."
  beneficiary: [developer]
  enables: ["A System One decider such as Jev, Clef, or spark-s1 behind the same contract", "A switch on Telegram"]
  addresses_problem: P1
source_pr: null
related:
  - "docs/architecture/designs/policy-deciders/contracts.md"
  - "docs/architecture/designs/priority-dev-vision/contracts.md"
---

# ADR-0055 — A policy rule can ask an HTTP decider, and one switch turns orchestrator answers on and off

## Context

On 2026-12-15 the engineer chose that the orchestrator answers team leads for
him, under the rule `orchestrator-reply` of `priority-policy.json` (ADR-0054).
He can turn that off only when he edits the file by hand, and the core file is
tracked package source. He also wants a rule of the policy to ask a fast
decision model whether an answer is safe. Such a model, called a System One
model here, takes a state and typed questions and returns calibrated
probabilities in 50 to 500 ms. He does not want to run one yet. He asked that
the architecture support the call.

## Options considered

The frontmatter lists each option with its reason. Three shaped the decision:

1. **A decider call inside `evaluate`.** The call would make the shared core
   async, and the Pi and Claude Code hosts share its copy.
2. **A host flag for the switch.** It hides the state from the policy file and
   needs a restart.
3. **The chosen option.** The policy file stays the control. A new verdict,
   DECIDE, carries a decider. `evaluate` returns ASK plus a decider field, and
   the host asks the decider.

## Decision

**The policy file is the control.** The host option `--policy <file>` names the
file that the host reads. When the file does not exist, the host copies the
core file to it once. The host never rewrites the core file. At each steer
decision the host stats the file, and it reads the file again when the mtime or
the size changed. A hand edit and the switch give the same result, with no
restart. A file that does not parse or does not validate gives a policy with no
file rules, so each reply gets ASK, and the page shows the state `error`.

**The switch.** `POST /api/policy` with the page token and `{ "answers": true |
false }` sets the verdict of `orchestrator-reply` to ALLOW or ASK. It keeps
every other rule, and it writes the file by rename. `GET /api/state` shows
`answerSwitch`: `on`, `off`, `custom` (the rule is absent or has another
verdict), or `error`. Each flip appends one line with the time and the author
`engineer` to a change log beside the file. The switch never changes a press of
the engineer, which never calls `evaluate`.

**The DECIDE verdict.** A file rule may have `"verdict": "DECIDE"` and a
`decider`: `url`, `timeout_ms`, `auth_env`, `allow_at`, and an optional
`deny_at`. The order of verdicts for one action is DENY, then ASK, then
DECIDE, then ALLOW. So a DENY rule wins before any call, and a switch set to off
(an ASK rule) asks the engineer before any call. For a winning DECIDE rule,
`evaluate` returns the verdict ASK, the rule id, and the `decider` field. A
caller that ignores the field is safe, because the verdict is ASK. Unless the
rule has `"scope": "steer"`, the two ADR-0053 guards run first as if the rule
were an ALLOW. When a guard gives ASK, no decider field is set, because a
decider cannot lift a guard. `evaluate` stays pure and sync. The policy hash
covers each `decider`.

**The decider call.** The steer tool resolves a decider field before it sends.
The call is one async HTTP POST of JSON: the action, a Reading summary, the last
response excerpt, and the rule id. The answer is `{ "verdict" }` or
`{ "allow_probability" }`. A probability at or above `allow_at` gives ALLOW,
under `deny_at` it gives DENY, and between the two it gives ASK. A timeout, a
network error, a status that is not 2xx, a body that is not JSON, an unknown
verdict, or an unset `auth_env` variable gives ASK. A failure never gives ALLOW.
A decider DENY opens an attention item with the verdict DENY. The key comes
from the env var that `auth_env` names, and the file never holds a key.

**The records.** The authorization record and the attention item name the
decider (its URL with no query string), its answer, and its latency.

**The reference decider.** A small `node:http` service in
`priority-dev/probes/reference_decider` answers the contract with a JSON-only
reply of an Ollama Cloud model. It stands in for a System One model. A fake
decider serves the tests. A System One model such as Jev, Clef, or spark-s1 is
out of scope.

**Not decided.** The engineer may want the switch to cover `continue` as well
as `reply`. The first build covers `reply` only.

## Consequences

- **Positive:** The engineer controls orchestrator answers with one button or a
  file edit. A faster model can later judge each answer behind the same
  contract, with no change to the core.
- **Constraint introduced:** `evaluate` never calls a network. A rule with a
  decider gives ASK plus a decider field, only the steer gate of a host asks the
  decider, and every failure of a decider gives ASK.
- **Negative / accepted:** A slow decider turns each reply into an attention
  item. A person and a program both write the policy file. The Pi and Claude
  Code copies of the core change by `sync-core`, with no change of behavior for a
  file with no decider.

## Value delivered

- **New capability:** The engineer turns orchestrator answers on and off with
  one button, and a policy rule can ask an HTTP decider.
- **Benefit:** The engineer decides how much the orchestrator answers for him,
  and a decision model can judge each answer later.
- **Beneficiary:** The engineer.

## Maps to

Context `cobuilder-priority`, modules `priority-dev/core/policy_execution`,
`priority-dev/hosts/durable/policy_source`, `priority-dev/hosts/durable/decider_call`,
`priority-dev/hosts/durable/steer_gate`, `priority-dev/hosts/durable/steer_delivery`,
`priority-dev/hosts/durable/engineer_channels`, and `priority-dev/probes/reference_decider`.
