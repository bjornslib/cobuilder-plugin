# Rubric: Slice 26 — A team lead with every tool in its own folder

Feature: priority-dev-vision
Epic: priority-dev-vision/E6
Slice goal: A team lead runs in a bubblewrap sandbox on the studio with every Pi tool and the sub-agent extension: it reads, writes, and runs only inside its folder and its session folder, and it can start its own sub agents. A live run shows a sub agent's file in the workspace, and a read of the `.env` and a write outside the folder both fail
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The sandbox confines the file system [CRITICAL]
**Must be true:** With a sandbox setting, the team lead starts as `bwrap` around the real pi. Each team lead has its own work and session folders (`<jobsRoot>/<childId>/work` and `/session`), and only those two are read-write; another team lead's folders are not in its sandbox, and two team leads never share a workspace. The system folders, node, the Pi install, and the team-lead agent folder are read-only. The home folder, the `.env`, the vault folder, and other session files are not in the sandbox. The secrets of slice 24 still reach the environment by name only, and no value is in the argv. Without the setting, the start is as before.
**Evidence to check:**
- Tests of `sandboxArgv` and of the launch script with a fake `bwrap` that records its argv, and the route argv.
- The live run: the team lead's attempts to read `~/priority-dev-vision/.env` and to write outside its folder both fail.
**Scoring:**
- 1.0 — the binds are tested, and both live escapes fail
- 0.5 — tested, but the live escapes are not shown
- 0.0 — no sandbox, or an escape succeeds

### C2 — Every tool and sub agents [CRITICAL]
**Must be true:** The team lead's pi gets every built-in tool (read, bash, edit, write, grep, find, ls) and the agent folder (`PI_CODING_AGENT_DIR`) whose settings load `@tintinweb/pi-subagents`. In the live run the team lead starts a sub agent, and the sub agent writes a file in the workspace.
**Evidence to check:**
- The argv test for the tools and the agent folder; the agent folder's settings on the studio; the live run's session file shows the sub-agent tool call, and the file exists.
**Scoring:**
- 1.0 — tools and agent folder tested, and the live sub agent wrote its file
- 0.5 — the tools are there, but no live sub agent
- 0.0 — neither

### C3 — The record keeps secrets out
**Must be true:** No key, token, or vault value appears in a committed file, the live evidence, or the host log.
**Evidence to check:**
- `grep -c` of the key and vault values over the evidence and the log.
**Scoring:**
- 1.0 — none
- 0.0 — one found

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/team_lead_sandbox/ (new), the launch in priority-dev/hosts/durable/secret_sharing/ and stop_delivery/, the host options in engineer_channels/web_page_host.ts, the setup of the agent folder on the studio, and the evidence file of this slice.

## Out of scope — do not penalise

- Network limits.
