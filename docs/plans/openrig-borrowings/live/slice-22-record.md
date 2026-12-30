# Live record: slice 22, A team lead that ends asks you

- Date: 2026-12-30 (all times UTC)
- Commit: 6a69dc44
- Host: WSL2 Linux, Node v22, `web_page_host.ts --team-leads local --sandbox`, port 62850, store and jobs under `/tmp`
- Model: `nvidia/z-ai/glm-5.3-flash` for orchestrator, inspector, stop reader, and team lead. `mistralai/mistral-large-4-1t-a52b` answered 410 (end of life), so this run does not use it.
- One host session served the records of slices 16, 17, 19, 20, 22, 25, and 26. The team leads are `scout` (`team-lead-7d8f6a7e-...`) and `writer` (`team-lead-222162ea-...`).

Verdict: PASS for a killed lead process and a host stop.

| Time | Action | Result |
| --- | --- | --- |
| 08:18:38 | `kill -9` of the `pi` process of `scout`, with work not done | |
| 08:18:43 | State read | 0 attention items |
| 08:19:23 | State read | One item #1, kind `process-exit`: "The process of team lead scout ended." Reason: "Its newest stop does not say that the work is done." |
| 08:19:36 to 08:28:41 | Two host restarts | Still one `process-exit` item |
| 08:20:05 | Host stop (`SIGTERM`) while `writer` ran | No item for `writer`. No lead process stayed alive |
| 08:21:44 | Host killed by the tool harness (job deadline) while `writer` ran | No `process-exit` item for `writer`. No lead process stayed alive |

The orchestrator did not steer `scout` again. The engineer had told it to leave `scout` stopped, so this run does not show what it does by itself.

## Not tested live

- A studio stop. This machine has no studio.
- A lead process that ends from its own fault, without a signal.
