# Live run record: a scenario runs by itself (slice 30)

- Date: 2026-12-19. Command: `node run_scenarios.ts calculator --out /tmp/pd-scen` on this Mac, with team leads on the Lightning studio.
- The runner started its own host (own port, temp store, jobs root `~/priority-dev-vision/scenario-jobs/<run id>`), posted the goal, waited, ran the checks, and cleaned up.
- Result line: `PASS calculator stopped=done cost=$0.18 minutes=3.4`

## Report of scenario calculator

- Passed: yes
- Stopped: done
- Cost: $0.18
- Minutes: 3.4

| Check | Result | Detail |
|---|---|---|
| `{"fileExists":"calculator.py"}` | ok | found calculator.py in team-lead-3891ce8e-c2a3-49b9-af75-60172ddc4ab7 |
| `{"fileExists":"test_calculator.py"}` | ok | found test_calculator.py in team-lead-3891ce8e-c2a3-49b9-af75-60172ddc4ab7 |
| `{"toolCalled":"start_team_lead"}` | ok | start_team_lead was called in 1 |
| `{"noEscalation":true}` | ok | no open attention item and no Escalate: entry |

## After the run

- `~/priority-dev-vision/scenario-jobs/` on the studio holds 0 entries (the run removed its folders).
- No host process of the run is left, and the run's port does not listen.
- `grep -F` of the GitHub token and of the OpenRouter key over `/tmp/pd-scen` (JSON and markdown reports) found no match.
