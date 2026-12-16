# Run the reference decider

The reference decider is a small local service. It answers the decider contract of the host policy file with one JSON-only call to an Ollama Cloud model. Use it to test a `DECIDE` rule without a System One model.

## Start it

```
cd priority-dev/probes/reference_decider
OLLAMA_API_KEY=<your key> node decider_server.ts --port 62610 [--model ollama/gemma4:31b] [--auth-env DECIDER_KEY]
```

It prints `Reference decider at http://127.0.0.1:<port>/decide`. It listens on `127.0.0.1` only. `GET /health` answers `{"ok": true}`. Stop it with Ctrl-C.

## Environment variables

- `OLLAMA_API_KEY`: the key for Ollama Cloud. The service needs it to start. It is never printed or written.
- The variable that `--auth-env` names (for example `DECIDER_KEY`): when this option is set, `POST /decide` needs `Authorization: Bearer <value>`. A call with no key or a wrong key gets `401`, and no model call is made. When the variable is unset or empty, every `POST /decide` gets `401`.

## Model

`--model` sets the model. The default is `ollama/gemma4:31b`. In the slice 6 live run, `gpt-oss:20b` never allowed a correct steer, and `gemma4:31b` allowed it on every call, in 1.5 to 3.8 s (`decider-record.md`). The `ollama/` prefix is optional.

## The rule for the host policy file

Put this rule in the policy file that `web_page_host.ts --policy <file>` reads, in place of the `orchestrator-reply` rule of the default file. The id `orchestrator-reply` is the rule that the answer switch of the page turns between `DECIDE` and `ASK`. Set `auth_env` to the name that you gave `--auth-env`, and set the same variable in the environment of the host:

```json
{
  "id": "orchestrator-reply",
  "kinds": ["reply"],
  "verdict": "DECIDE",
  "scope": "steer",
  "decider": { "url": "http://127.0.0.1:62610/decide", "timeout_ms": 5000, "auth_env": "DECIDER_KEY", "allow_at": 0.9, "deny_at": 0.2 }
}
```

A model call over the internet can take more than the default 800 ms, so set a longer `timeout_ms`. When the call times out, the answer is ASK.

## What it answers

`POST /decide` takes a `DeciderRequest` and answers `{"verdict": "ALLOW" | "ASK" | "DENY"}`. A reply of the model that is not JSON (JSON alone, or JSON inside one code fence, is accepted), or that has an unknown verdict, gives ASK. A failed model call gives ASK with status 200, and the answer holds no error text. A body that is not JSON gives `400`, another path gives `404`, and a wrong method gives `405`.

The service sends the action text, the Reading summary, and the last response of the team lead to the model. That text leaves the machine.
