#!/usr/bin/env bash
# Start the priority-dev host on the studio. ~/.lightning_studio/on_start.sh runs this at each studio
# start. The studio keeps its disk, but these node_modules folders do not come back, so this installs
# each folder that has no complete install. With state/host.off it installs and starts no host.
root=$HOME/priority-dev-vision
src=$root/priority-dev
state=$root/state
. "$HOME/.nvm/nvm.sh" >/dev/null
set -eu
export PATH="$HOME/.local/bin:$PATH"

# npm writes node_modules/.package-lock.json last, so the file marks a complete install.
install() {
  cd "$root/$1"
  shift
  [ -f node_modules/.package-lock.json ] && return 0
  npm ci --no-audit --no-fund "$@"
}

install pi-cli
install team-lead-agent/npm --omit=peer --legacy-peer-deps
install priority-dev
(cd "$src" && uv sync --frozen)
echo "pi $("$root/pi-cli/node_modules/.bin/pi" --version)"

mkdir -p "$state"
chmod 700 "$state"
[ -e "$state/host.off" ] && exit 0
# The session does not exist after a studio start.
tmux kill-session -t priority-host 2>/dev/null || true
tmux new-session -d -s priority-host "exec bash '$src/tools/machines/lightning_studio/host.sh'"
