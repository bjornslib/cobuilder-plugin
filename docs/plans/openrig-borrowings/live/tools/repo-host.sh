#!/usr/bin/env bash
# A throwaway host from priority-dev-run for one repo job: Mistral for every role, team leads on the studio, no Telegram.
set -euo pipefail
wt=${WT:-/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/openrig-borrowings}
RH=/teamspace/studios/this_studio/priority-dev-vision
OPENROUTER_API_KEY=$(ssh -n -o BatchMode=yes lightning "grep -h '^OPENROUTER_API_KEY=' $RH/.env | tail -1 | cut -d= -f2-" | tr -d "\"' \r"); export OPENROUTER_API_KEY
WEB_PAGE_TOKEN=$(cat /tmp/e2e/token); export WEB_PAGE_TOKEN
unset TELEGRAM_BOT_TOKEN
M=openrouter/mistralai/mistral-5-flash
export PRIORITY_ORCHESTRATOR_MODEL=$M PRIORITY_INSPECTOR_MODEL=$M PRIORITY_STOP_READER_MODEL=$M PRIORITY_TEAM_LEAD_MODEL=$M
cd "$wt/priority-dev/hosts/durable/engineer_channels"
exec node web_page_host.ts --store ${STORE_DIR:-/tmp/e2e/repo}/store.sqlite --port ${PORT:-62718} \
  --team-leads ssh:lightning --home "$RH" --sandbox --vault-dir "$RH/${VAULT:-secrets}" ${CONFIG:+--config "$CONFIG"} --pi-path "$RH/pi-cli/node_modules/.bin/pi" \
  --repos-root "$RH/e2e-repos" --jobs-root "$RH/e2e-jobs/${JOBS:-repo}" --agent-template "$RH/team-lead-agent" \
  --nvm-dir /teamspace/studios/this_studio/.nvm --sandbox-ro "$RH/pi-cli"
