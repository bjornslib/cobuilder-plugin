# Live record: slice 25, The page shows the own session of a team lead

- Date: 2026-12-30 (all times UTC)
- Commit: 6a69dc44
- Host: WSL2 Linux, Node v22, `web_page_host.ts --team-leads local --sandbox`, port 62850, store and jobs under `/tmp`
- Model: `nvidia/z-ai/glm-5.3-flash` for orchestrator, inspector, stop reader, and team lead. `mistralai/mistral-large-4-1t-a52b` answered 410 (end of life), so this run does not use it.
- One host session served the records of slices 16, 17, 19, 20, 22, 25, and 26. The team leads are `scout` (`team-lead-7d8f6a7e-...`) and `writer` (`team-lead-222162ea-...`).

Verdict: PASS. The vault held a fake `DEMO_TOKEN`. No real secret was used.

At 08:21:29 `writer` ran `sleep 40; cat data.txt`, and `data.txt` held the fake vault value.

| Time | Read | Result |
| --- | --- | --- |
| 08:22:45 | `GET /api/conversation/<writer>?src=own` | `input`, `assistant`, `tool-call`, and `tool-result` entries (`bash`, `Agent`, `raise_blocker`, `board`). Raw value count 0, `[secret:DEMO_TOKEN]` count 1 |
| 08:22:45 | State and conversation list | Raw value count 0 |
| 08:23 | The stop of `writer` to the orchestrator | Holds `release token: [secret:DEMO_TOKEN]` |
| 08:28:41 | Headless browser, `#conv=<writer>&src=own` | Raw value not in the page text. Marker count 7 |
| 08:28:49 | Orchestrator conversation | Raw value count 0, marker count 5 |

The tool result in the own view read:

```
release token: [secret:DEMO_TOKEN]
```

- The view without `src=own` showed only `gate`, `authorization`, `message`, and `attention` entries.
- The session file of the job, inside its job folder, holds the raw value. The redaction applies to the views.

## Not tested live

- The rule that only the coding harness adapter parses the file. That is a static fact.
