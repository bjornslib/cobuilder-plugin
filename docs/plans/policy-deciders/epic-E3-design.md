# Epic Technical Solution Design: E3 — Reference decider

Feature: policy-deciders
Epic ID: policy-deciders/E3

## Scope and Intent

A small local service answers the decider contract of E2 with a fast JSON model
call. The engineer can then test E2 end to end without a System One model. An
Ollama Cloud model stands in for that model. A fake decider for tests comes
with E2.

## Files Touched

- `priority-dev/probes/reference_decider/`
  - `package.json` (a new workspace, also listed in `priority-dev/package.json`)
  - `decider_server.ts` and `decider_server.test.ts`
  - `decider_model.ts`
  - `decider_prompt.md`
  - `run.md`
  - `decider-record.md`

## Types & Signatures

```ts
function startDeciderServer(o: { port: number; hostname?: string; model: ModelClient; authEnv?: string }): Promise<{ url: string; close(): Promise<void> }>;
function decide(request: DeciderRequest, model: ModelClient): Promise<{ verdict: "ALLOW" | "ASK" | "DENY" }>;
```

- `POST /decide` takes `DeciderRequest` and answers `{ "verdict": ... }`. `GET /health` answers `{ "ok": true }`.
- The service listens on `127.0.0.1`. When `authEnv` names a set variable, it needs that Bearer key and answers `401` otherwise.
- `decide` sends one prompt (`decider_prompt.md`) with the action, the Reading summary, and the last response. It asks for JSON only. A reply that is not JSON, or has an unknown verdict, gives `ASK`. The service never answers ALLOW from a failed model call.
- The model comes from the `--model` option. The slice picks a small Ollama Cloud model and records its name, and uses `OLLAMA_API_KEY` as the orchestrator model does. The `ModelClient` of `probes/answer_quality/ollama_client.ts` is the pattern.

## Slice Decomposition

1. Slice 5, A reference decider. Needs slice 4.
2. Slice 6, The decider decides a live steer. Needs slice 5, slice 2, and slice 4.

## Test Plan

- Slice 5: `decider_server.test.ts` starts the server with a stub model and runs `askDecider` of E2 against it: ALLOW, DENY, ASK, a model reply that is not JSON, the Bearer check, and `/health`.
- Slice 6: a live run on the web page host with a rule `orchestrator-reply` (the id that the answer switch turns) that points at the service. One steer that the model allows reaches the team lead. One steer that the model denies opens an item that names the decider. `decider-record.md` quotes both, with the latency, the model, and the timeout. A blind rubric scores the record.

## Risks & Open Questions

- A model call over the internet may take more than 800 ms. The record states the latency. If the timeout is too short, the live run shows ASK, and the record says so. The rule may set a longer `timeout_ms`.
- A JSON-only reply is a convention. The service checks it and falls back to ASK.
- The service gets the last response of a team lead. It runs on `127.0.0.1`, and the model call leaves the machine. The record names this.
