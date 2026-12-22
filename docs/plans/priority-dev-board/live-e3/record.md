# Live end-to-end record: epic E3, slices 9 to 11

Date: 2026-12-22. Host code: `356d17a5`. Orchestrator and team lead model:
`openrouter/deepseek/deepseek-v4-pro-0813`. One sandboxed team lead on the second
machine, started by the real host.

| Check | Result | Evidence |
|---|---|---|
| The lead posts to a new channel `e3-live` | pass | `lead-session-excerpt.jsonl` lines 1-2 |
| The lead reads the thread back | pass | `lead-session-excerpt.jsonl` lines 3-4 |
| The host's store holds the post under the seat's address | pass | `board.jsonl` |
| The sub agent has no `board` tool | pass | `sub-agent-excerpt.jsonl`; the sub agent session holds 0 lines with a board tool |
| The page shows the lead's final report | pass | `page-work.webp`, `page-conversations.webp` |
| The stop reading of the lead | **fail** | The reader model `glm-5.4` on Ollama is at its monthly limit, so the lead still showed `working` |

The first try failed: the clean checkout lacked the git-ignored
`probes/remote_coding/known_hosts`. It passed after the file was copied in.
No key is in these files.
