# Architecture: policy-deciders

Grounded in `docs/architecture/designs/policy-deciders/contracts.md` and
ADR-0055. Each line is a prediction until a slice confirms it.

## Fit

| Module | Role | Change |
|---|---|---|
| `priority-dev/core/policy_execution/` | `Rule` gets the verdict DECIDE and a `decider`. `evaluate` returns ASK plus a `decider` field. A policy builder loads and validates a file. | Changed, and copied to the Pi and Claude Code hosts by `sync-core` |
| `priority-dev/hosts/durable/policy_source/` | Reads the host policy file when its mtime changes. Sets the answer switch. Appends the change log. | New |
| `priority-dev/hosts/durable/decider_call/` | One async HTTP call to a decider, with a timeout, thresholds, and a fail-closed answer. | New |
| `priority-dev/hosts/durable/steer_gate/` | `steerGate` takes the current policy and copies the `decider` field into the gate decision. | Changed |
| `priority-dev/hosts/durable/steer_delivery/` | The steer tool resolves a `decider` field. The authorization record gets `decidedBy`. | Changed |
| `priority-dev/hosts/durable/attention_notification/` | The reason of an attention item names the decider. | Changed |
| `priority-dev/hosts/durable/engineer_channels/` | `POST /api/policy`, `answerSwitch` in `GET /api/state`, the switch on the page, and `--policy`. | Changed |
| `priority-dev/probes/reference_decider/` | The reference decider service and the live record. | New workspace |
| `priority-dev/hosts/pi/`, `priority-dev/hosts/claude-code/` | Copies of the core. No behavior change. | Core copy only |

## Endpoints

- `POST /api/policy` and the field `answerSwitch` of `GET /api/state`, on the web gateway. Both need the page token.
- `POST <decider.url>`: the decider contract of `contracts.md`. The URL comes from a file rule.
- The reference decider: `POST /decide` and `GET /health`, on `127.0.0.1`.

## Data

- The host policy file: JSON, `version` 1 and a list of rules. It is the one control. The core file `priority-policy.json` is its default copy source and stays read only.
- The policy change log: `<policy file>.changes.jsonl`, one line for each flip.
- `AuthorizationRecord.decidedBy` and the reason of an attention item: Durable documents in the host store.

## Flow

1. The engineer flips the switch on the page, or edits the policy file.
2. The orchestrator asks the steer tool to send a reply. The tool calls the steer gate with the current policy.
3. `evaluate` decides. A DENY rule or an ASK rule decides at once. A DECIDE rule gives ASK plus a decider field.
4. For a decider field, the tool asks the decider over HTTP, and it maps the answer to ALLOW, ASK, or DENY. Every failure gives ASK.
5. ALLOW writes the authorization record, with the decider named, and sends the steer. ASK and DENY open an attention item that names the decider.

## External

- A decider endpoint that the engineer names in a rule. The reference decider is one such endpoint. A System One model (Jev, Clef, spark-s1) may be another later.
- Ollama Cloud, for the reference decider only: `OLLAMA_API_KEY`, as for the orchestrator model. No key goes in a file or a record.
- A decider key, when a rule needs one: the env var that `auth_env` names.
- Tracker: the beads tracker, through `tracker.py`.
