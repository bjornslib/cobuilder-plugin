#!/usr/bin/env bash
# Run the web page host of priority-dev on the studio, and start it again after each failure. A clean exit ends the script.
# on_start.sh runs it in the tmux session priority-host. The host writes to state/host.log, without the page token.
# It serves the page on the Unix socket state/web.sock and on no TCP port; open.sh on the laptop forwards to it.
# state/host.env is optional shell. It may set PRIORITY_TELEGRAM_ALLOW, PRIORITY_TELEGRAM_USER, TELEGRAM_API_URL,
# PRIORITY_*_MODEL, PRIORITY_MODEL_KEY_ENV, PRIORITY_OPENROUTER_IGNORE, PRIORITY_AWAKE_AFTER_WORK_MINUTES, PRIORITY_AWAKE_WAITING_MINUTES,
# and PRIORITY_REPORT_AT (HH:MM in the time of the studio, the daily day report on Telegram; it needs PRIORITY_TELEGRAM_ALLOW).
root=$HOME/priority-dev-vision
src=$root/priority-dev
state=$root/state
. "$HOME/.nvm/nvm.sh" >/dev/null
set -uo pipefail
umask 077
export PATH="$HOME/.local/bin:$PATH"
mkdir -p "$state" "$root/secrets"
chmod 700 "$state"

[[ -s $state/page-token ]] || openssl rand -hex 16 >"$state/page-token"
chmod 600 "$state/page-token"

if [[ -f $state/host.env ]]; then
  set -a
  . "$state/host.env"
  set +a
fi

# The value of the last active NAME= or export NAME= line of .env, without quotes and CR.
key() {
  local value
  value=$(sed -nE "s/^(export )?$1=//p" "$root/.env" 2>/dev/null | tail -n 1)
  value=${value%$'\r'}
  value=${value#[\"\']}
  printf '%s' "${value%[\"\']}"
}

for name in OPENROUTER_API_KEY NVIDIA_API_KEY OLLAMA_API_KEY COPILOT_GITHUB_TOKEN CLAUDE_CODE_OAUTH_TOKEN AWS_BEARER_TOKEN_BEDROCK AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN; do
  value=$(key "$name")
  [[ -n $value ]] && export "$name=$value"
done
export WEB_PAGE_TOKEN="$(<"$state/page-token")"
# A stand-in Telegram gets a marker, never the real bot token. The host turns Telegram off without a token.
if [[ -n ${TELEGRAM_API_URL:-} ]]; then
  export TELEGRAM_BOT_TOKEN=stand-in-token
else
  value=$(key TELEGRAM_TOKEN)
  [[ -n $value ]] && export TELEGRAM_BOT_TOKEN="$value"
fi
unset value

cd "$src/hosts/durable/engineer_channels" || exit 1
args=(
  --store "$state/store.sqlite" --socket "$state/web.sock"
  --team-leads local --sandbox --home "$root" --env-file "$root/.env"
  --vault-dir "$root/secrets" --pi-path "$root/pi-cli/node_modules/.bin/pi"
  --repos-root "$root/repos" --jobs-root "$root/jobs"
  --agent-template "$root/team-lead-agent" --nvm-dir "$HOME/.nvm" --sandbox-ro "$root/pi-cli"
  --beat "$state/beat"
)
# With none, the host gives the team leads each provider key that .env holds.
[[ -n ${PRIORITY_MODEL_KEY_ENV:-} ]] && args+=(--model-key-env "$PRIORITY_MODEL_KEY_ENV")
[[ -n ${PRIORITY_AWAKE_AFTER_WORK_MINUTES:-} ]] && args+=(--awake-after-work-minutes "$PRIORITY_AWAKE_AFTER_WORK_MINUTES")
[[ -n ${PRIORITY_AWAKE_WAITING_MINUTES:-} ]] && args+=(--awake-while-waiting-minutes "$PRIORITY_AWAKE_WAITING_MINUTES")
if [[ -n ${PRIORITY_TELEGRAM_ALLOW:-} ]]; then
  args+=(--telegram-allow "$PRIORITY_TELEGRAM_ALLOW")
  [[ -n ${PRIORITY_TELEGRAM_USER:-} ]] && args+=(--telegram-all-jobs "$PRIORITY_TELEGRAM_USER")
  [[ -n ${PRIORITY_REPORT_AT:-} ]] && args+=(--report-at "$PRIORITY_REPORT_AT")
fi

# Keep the page token out of the log.
hide() {
  local line
  while IFS= read -r line || [[ -n $line ]]; do
    [[ $line == *'#token='* ]] && line="${line%%#token=*}#token=<see page-token>"
    printf '%s\n' "$line"
  done
}

until node web_page_host.ts "${args[@]}" 2>&1 | hide >>"$state/host.log"; do
  echo "host exited with a failure: starting it again" >>"$state/host.log"
  sleep "${PRIORITY_RESTART_PAUSE:-10}"
done
