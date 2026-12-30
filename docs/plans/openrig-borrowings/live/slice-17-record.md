# Live record: slice 17, One config file sets the models

- Date: 2026-12-30 (all times UTC)
- Commit: 6a69dc44
- Host: WSL2 Linux, Node v22, `web_page_host.ts --team-leads local --sandbox`, port 62850, store and jobs under `/tmp`
- Model: `nvidia/z-ai/glm-5.3-flash` for orchestrator, inspector, stop reader, and team lead. `mistralai/mistral-large-4-1t-a52b` answered 410 (end of life), so this run does not use it.
- One host session served the records of slices 16, 17, 19, 20, 22, 25, and 26. The team leads are `scout` (`team-lead-7d8f6a7e-...`) and `writer` (`team-lead-222162ea-...`).

Verdict: PASS through the page API. The Settings tab was not used in a browser.

| Time | Action | Result |
| --- | --- | --- |
| 08:08:04 | Save of the unlisted model `nvidia/mistralai/not-a-model` | 400, `{"field":"teamLead","error":"No model list holds nvidia/mistralai/not-a-model, so nothing was saved"}` |
| 08:08:04 | Save of the unknown field `models.teamLed` | 400, `{"error":"Unknown field models.teamLed"}` |
| 08:08:10 | Save of a listed model | 200. The host wrote `store/priority.yaml` (`version: 1`, `models.team_lead`, `sub_agent`) and `host.sqlite.config-changes.jsonl` |
| after 08:08:10 | Save with a stale file hash | 409, `"The config file changed since the page read it."` |
| 08:08:19, 08:09:50 | A second host (port 62851) started with a copy of the file | It showed the same values, with the config file as their source |
| 08:09:35 | Save of `teamLead` = glm, `subAgent` = minimax | Saved. The start flag named minimax for the lead |
| 08:09:50 | Start of the first new team lead, `scout` | Its session ran `nvidia/z-ai/glm-5.3-flash`, so the config file wins over the flag |
| 08:17:28 | Save of `subAgent` = `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b` | 200. The change log held 3 entries. The next lead used it (see the slice 19 record) |

## Not tested live

- An edit through the Settings tab of the page.
- A second host on a different machine.
