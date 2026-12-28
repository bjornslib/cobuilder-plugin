# Live record: epics E4 and E5

Date: 2026-12-22. Host: `web_page_host.ts` on the engineer's Mac, its own store,
Telegram off. Team leads: sandboxed Pi 1.8.0 on the second machine. Orchestrator
and team lead model: `openrouter/deepseek/deepseek-v4-pro-0813`. Stop reader:
`openrouter/z-ai/glm-5.4`. Code: `80152615`, then `353505e2` for slice 20.

## What ran live

| Behaviour | Seen |
|---|---|
| A post that names `/root` wakes the orchestrator once | One `board-data` input |
| Two posts made together | One input that holds both |
| `restart_team_lead` on a running lead | "already runs. Nothing was started." |
| `restart_team_lead` after `kill -9` of the host | The lead started on its session with no task |
| `kill -9` during a board call | One `board-pending` input: `get_channels`, outcome unknown |
| A post that names an idle lead | The lead got `Read board thread <id>`, 1 s after the post, and no post text |
| A post that names a lead that waits | Attention item `lead-waits-for-engineer`; no line in its session |
| The same after a host restart, with the lead running | A second item; no line |
| Allow, then a second press | `sent`, then `unknown`; the lead read the thread |
| Deny | Nothing sent |
| A post after the lead's next stop (`done`) | The line went with no press |

`host-inputs.jsonl` holds the board inputs of the orchestrator.
`lead-steer-lines.txt` holds each fixed line in the lead sessions.

## Not run live

- The cap of 50 orchestrator wakes a day and of 10 steers an hour for each lead.
  Only the offline tests cover them.

## Found by this run

1. **Fixed (slice 20).** After a restart, each steer was `stale`, and Allow on
   that item stayed `stale`. The host kept the Readings in memory only.
2. **Open.** The `--env-file` flag of `web_page_host.ts` fails: Node takes it
   for its own flag. The run used the default `.env` beside the vault folder.
3. **Open.** The web page shows `working` for a lead that asked a question and
   has no attention item.
4. **Open.** The web page and the orchestrator do not see that the host sent a
   team lead the fixed line.
