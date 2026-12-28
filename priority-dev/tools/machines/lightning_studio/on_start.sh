#!/usr/bin/env bash
# Start the priority-dev host and its idle guard on the studio. ~/.lightning_studio/on_start.sh runs this at
# each studio start. The studio keeps its disk, but these node_modules folders do not come back, so this
# installs each folder that has no complete install. With state/host.off it installs, and starts neither.
# One run at a time: a second run, or a deploy.sh, waits for the lock on on_start.lock.
root=$HOME/priority-dev-vision
src=$root/priority-dev
state=$root/state
. "$HOME/.nvm/nvm.sh" >/dev/null
set -eu
export PATH="$HOME/.local/bin:$PATH"
exec 9>>"$root/on_start.lock"
# The studio has flock. A laptop without it runs with no lock.
if command -v flock >/dev/null; then flock 9; fi

# The studio disk restores lazily after a start, so a step can fail. It gets six tries.
retry() {
  for _ in {1..5}; do
    "$@" && return 0
    sleep "${PRIORITY_RETRY_PAUSE:-10}"
  done
  "$@"
}

# npm writes node_modules/.package-lock.json last, so the file marks a complete install.
install() {
  cd "$root/$1"
  shift
  [ -f node_modules/.package-lock.json ] && return 0
  retry npm ci --no-audit --no-fund "$@"
}

install pi-cli
install team-lead-agent/npm --omit=peer --legacy-peer-deps
install priority-dev
# A studio start can leave part of .venv, with no .venv/bin, and uv sync then fails on it.
[ -x "$src/.venv/bin/python" ] || retry rm -rf "$src/.venv"
(cd "$src" && retry uv sync --frozen)
echo "pi $("$root/pi-cli/node_modules/.bin/pi" --version)"

mkdir -p "$state"
chmod 700 "$state"
[ -e "$state/host.off" ] && exit 0
# start_session <name> <script of this folder>
start_session() {
  # The session does not exist after a studio start.
  tmux kill-session -t "$1" 2>/dev/null || true
  # The tmux server stays, so it must not get the lock.
  tmux new-session -d -s "$1" "exec bash '$src/tools/machines/lightning_studio/$2'" 9>&-
}
start_session priority-host host.sh
start_session priority-guard guard.sh
