#!/usr/bin/env bash
# Put back the two Pi installs of priority-dev after a studio start. The studio keeps its disk, but
# these node_modules folders do not come back. ~/.lightning_studio/on_start.sh runs this at each start,
# from a copy at ~/priority-dev-vision/bin/. A folder with a complete install is left as it is.
root=$HOME/priority-dev-vision
. "$HOME/.nvm/nvm.sh" >/dev/null
set -eu

# npm writes node_modules/.package-lock.json last, so the file marks a complete install.
install() {
  cd "$root/$1"
  shift
  [ -f node_modules/.package-lock.json ] && return 0
  npm ci --no-audit --no-fund "$@"
}

install pi-cli
install team-lead-agent/npm --omit=peer --legacy-peer-deps
echo "pi $("$root/pi-cli/node_modules/.bin/pi" --version)"
