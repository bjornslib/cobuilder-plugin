# Live record: a replay tests the orchestrator alone (slice 32)

Date: 2026-12-19. `node scenario_replay/replay_scenarios.ts <recording>` replays a recording that `run_scenarios.ts` wrote, with the real orchestrator model (OpenRouter) and no team lead and no machine.

```
PASS report-to-engineer | tool calls not equal to the recording | team leads started 1, recorded 1 | failed: none | skipped: {"fileExists":"hello.py","contains":"print"} (skipped: needs a team lead)
```

- The recording holds 1 stop and the tool calls of the live run. The live model chose other tool calls in the replay, so the line says `tool calls not equal`. The replay passes on its checks: the three that need no team lead. It skips `fileExists` for the missing team lead.
