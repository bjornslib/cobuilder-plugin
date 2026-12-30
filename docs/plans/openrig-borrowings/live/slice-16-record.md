# Live record: slice 16, The live restart report

- Date: 2026-12-30 (all times UTC)
- Commit: 6a69dc44
- Host: WSL2 Linux, Node v22, `web_page_host.ts --team-leads local --sandbox`, port 62850, store and jobs under `/tmp`
- Model: `nvidia/z-ai/glm-5.3-flash` for orchestrator, inspector, stop reader, and team lead. `mistralai/mistral-large-4-1t-a52b` answered 410 (end of life), so this run does not use it.
- One host session served the records of slices 16, 17, 19, 20, 22, 25, and 26. The team leads are `scout` (`team-lead-7d8f6a7e-...`) and `writer` (`team-lead-222162ea-...`).

Verdict: PARTIAL. A host restart with a lead in a run is covered. A studio stop and start is not.

## Restart 1, 08:10:49, `scout` stopped with its reading in progress

- Lead processes: 3 before, 0 after the stop, 3 after the restart.
- The reading became `not read: The host restarted during the reading.`
- The orchestrator said that two empty stops were host restarts during a reading, and it restarted `scout`.

## Restart 2, 08:20:05, `writer` in a run

| Fact | Before (08:20:05) | Stopped (08:20:11) | After (08:20:36) |
| --- | --- | --- | --- |
| Lead processes | 3 (`bwrap`, `bwrap`, `pi`) | 0 | 3 new |
| Session file lines | 5 | | 6 |
| Lead state | `working` | | `working` |
| Entries in the agent folder `npm/node_modules` | 0 | | 0 |
| `agents/general-purpose.md` model | nemotron (configured) | | same, file written again |

- The host told the orchestrator: "Team lead ... was cut off in a run: the host stopped before the run ended. It does not go on by itself. Steer it if its work is still needed."
- The orchestrator said: "Writer was cut off mid-run, so I steered it to continue." The session got that steer at 08:20:27.
- Lost: the model call in progress. No tool had run, so the lead did the task from the start, and it completed it.
- Pi packages: the lead settings list `npm:@tintinweb/pi-subagents`. The agent folder holds no installed copy, so the package loads from elsewhere [INFERENCE]. The `Agent` tool call of `writer` succeeded after the restart (08:21:29).

## Not tested live

- A studio stop and start. This machine has no studio.
- A restart while a tool call ran.

## Other findings of this session

- In WSL2 the lead sandbox had no DNS: `getaddrinfo EAI_AGAIN integrate.api.nvidia.com`. `/etc/resolv.conf` links to `/mnt/wsl/resolv.conf`, which the sandbox does not bind. The page showed an empty stop, "(The stop has no response.)". The run used `--sandbox-ro /mnt/wsl/resolv.conf`.
- The first host, on the end-of-life model, showed no error on the web page. The page held only the message of the engineer.
- Line 7 of `priority-dev/.env` is a stray line with no name. It made the day report digest fail with a `command not found` error.
