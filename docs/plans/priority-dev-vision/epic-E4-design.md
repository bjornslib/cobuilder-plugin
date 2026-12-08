# Epic Technical Solution Design: E4 — Stop reading route

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E4

## Scope and Intent

Route R2a carries a team-lead stop to the orchestrator and a steer back.
The host reads `agent_settled`, runs `priority read` through pi-env, and
admits a quoted `ChildReading`. The steer tool sends only on ALLOW of the
steer gate. The probe tries R1 or R2b only when R2a fails a check.

## Files Touched

- `priority-dev/hosts/durable/{host.ts,team_lead_route.ts,rpc_team_lead.ts,child_reading.ts,session_transcript_tool.ts,steer_tool.ts,steer_gate.ts,authorization_record.ts,probe-record.md}`
- `priority-dev/hosts/durable/tests/{child_reading,rpc_team_lead,steer_gate,steer_tool,session_transcript_tool}.test.ts`
- `docs/architecture/contexts/cobuilder-priority/boundary.yaml`: covers `priority-dev/hosts/durable`

## Types & Signatures

See `03-program-design.md`, Types & signatures. The fixed rule list:

| Order | Rule | Verdict |
|---|---|---|
| 1 | The child is not a known team lead | DENY |
| 2 | The newest Reading has `needs_human` or an abstain | DENY |
| 3 | `readingHash` is not the newest Reading | DENY |
| 4 | The steer text is longer than 4000 characters | DENY |
| 5 | The steer follows a D1 step of kind `continue` with `score_holds` true | ALLOW |
| — | No match | ASK |

## Slice Decomposition

1. Slice 8, A stop reaches the orchestrator. Needs slices 1 and 5.
2. Slice 9, The steer gate decides each steer. Needs slice 8.
3. Slice 10, The probe names a route. Needs slices 8 and 9.

## Test Plan

- Slice 8: `child_reading.test.ts` (one input for each leaf id, the data block), `rpc_team_lead.test.ts` (a fake process), `session_transcript_tool.test.ts`.
- Slice 9: `steer_gate.test.ts` (each rule, no match gives ASK) and `steer_tool.test.ts` (record before send, stale, duplicate after a restart, ASK sends nothing).
- Slice 10: the blind rubric scores `probe-record.md`, with a live run and the D1 score on its stops.

## Risks & Open Questions

- Rule 5 is the one ALLOW. The engineer may want no ALLOW until E5.
- The search for a sent steer in the session file depends on how Pi stores a steer. Slice 9 records the shape.
- The `cobuilder-priority` boundary record is stale. Slice 8 verifies it again.
