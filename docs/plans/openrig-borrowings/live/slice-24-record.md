# Live record: slice 24, the day report reaches Telegram once a day

- Date: 2026-12-30. Branch `design/openrig-borrowings`, commit `51a9e326d9`.
- Host machine: local WSL2 Linux (`Australia/Sydney`, AEDT, UTC+11). The `--report-at` flag used this host-local time zone (AEDT).
- Note on environment: this run used the local WSL2 machine rather than a Lightning studio, and passed `node --no-network-family-autoselection` so Node connected to `api.telegram.org` over IPv4.
- Bot: `@tsunhappy_bot` (real Telegram Bot API). Allowed sender: `1959889785` (`@bjorn_u`).
- Store: `/tmp/live-s24/store.sqlite` (fresh store for Run 1, reused unchanged for Run 2).

## Command

```sh
TELEGRAM_BOT_TOKEN=<redacted> WEB_PAGE_TOKEN=<redacted> \
  node --no-network-family-autoselection \
  priority-dev/hosts/durable/engineer_channels/web_page_host.ts \
  --store /tmp/live-s24/store.sqlite \
  --port 62624 \
  --telegram-allow 1959889785 \
  --report-at 20:52 \
  --team-leads local \
  --sandbox \
  --agent-template /tmp/priority-local/agent-template \
  --nvm-dir /tmp/priority-local/nvm \
  --sandbox-ro /home/bjornschliebitz/.local \
  --jobs-root /tmp/priority-local/jobs \
  --repos-root /tmp/priority-local/repos \
  --vault-dir /tmp/priority-local/vault \
  --env-file /home/bjornschliebitz/cobuilder-plugin/priority-dev/.env \
  --model-key-env NVIDIA_API_KEY \
  --pi-path /home/bjornschliebitz/.local/bin/pi
```

## Run 1 — initial send (20:52:41 AEDT)

```text
Host local time: 2026-12-30T20:52:41.876279 AEDT --report-at 20:52
models: orchestrator=nvidia/z-ai/glm-5.3-flash inspector=nvidia/z-ai/glm-5.3-flash stopReader=nvidia/z-ai/glm-5.3-flash teamLead=nvidia/z-ai/glm-5.3-flash
Open the web page: http://127.0.0.1:62624/#token=<redacted>
Telegram is on for 1 sender(s).
```

Store document `priority.day_reports` after Run 1 (2 revisions: `sending`, then `sent`):

```json
{"reports":{"2026-12-30":{"report":{"date":"2026-12-30","from":1798537962668,"to":1798624362668,"sections":{"ran":[],"reportedDone":[],"stillOpen":[],"needsYou":[],"yourDecisions":[],"heldBack":[],"sentWithoutYou":[]},"counts":{"escalations":0,"blockedSteers":0},"unread":[],"tone":"quiet"},"state":"sent","sentAt":1798624363794}}}
```

Result: one day report reached real Telegram (`chat_id` `1959899785`) at `20:52:43 AEDT` (`sentAt: 1798624363794`), with zero errors.

## Run 2 — restart on the same store (20:52:51 AEDT)

The same command ran again against `/tmp/live-s24/store.sqlite` for 8 seconds.

```text
models: orchestrator=nvidia/z-ai/glm-5.3-flash inspector=nvidia/z-ai/glm-5.3-flash stopReader=nvidia/z-ai/glm-5.3-flash teamLead=nvidia/z-ai/glm-5.3-flash
Open the web page: http://127.0.0.1:62624/#token=<redacted>
Telegram is on for 1 sender(s).
```

Store document `priority.day_reports` after Run 2: still 2 revisions, `state: "sent"`, `sentAt: 1798624363794`. No second report was sent.
