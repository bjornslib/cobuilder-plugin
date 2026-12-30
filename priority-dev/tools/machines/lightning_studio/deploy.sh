#!/usr/bin/env bash
# Copy the priority-dev of this working tree to the studio, then install and start it there.
# Usage: deploy.sh [--config <file>]. PRIORITY_MACHINE names the ssh host, default lightning.
# --config copies the file to the studio as the config file of the host (ADR-0060). With none, the file of the studio stays.
# The studio ~/.lightning_studio/on_start.sh gets one line that runs on_start.sh at each studio start.
set -euo pipefail
machine=${PRIORITY_MACHINE:-lightning}
src=$(cd "$(dirname "$0")/../../.." && pwd)

config=
if (($#)); then
  if [[ $# != 2 || $1 != --config ]]; then
    echo "usage: deploy.sh [--config <file>]" >&2
    exit 2
  fi
  config=$2
  if [[ ! -f $config ]]; then
    echo "deploy: no config file at $config" >&2
    exit 1
  fi
fi

# Git ignores this file, and the stop reader of the host needs it.
program=probes/programs/gepa-armC3s-seeded-budget5-seed7.json
if [[ ! -f $src/$program ]]; then
  echo "deploy: no program file at $src/$program" >&2
  exit 1
fi

# The lock of on_start.sh: a start that installs now ends first, and no start installs under a change here.
lock='exec 9>>~/priority-dev-vision/on_start.lock; if command -v flock >/dev/null; then flock 9; fi'

# A tar stream, because the studio has no rsync. It deletes nothing there. COPYFILE_DISABLE stops the macOS ._ files.
COPYFILE_DISABLE=1 tar -czf - --exclude=node_modules --exclude=.venv --exclude=.env --exclude=__pycache__ \
  --exclude=.pytest_cache --exclude=probes/logs --exclude=fixtures/real -C "$src" . |
  ssh "$machine" "mkdir -p ~/priority-dev-vision/priority-dev && { $lock && tar -xzf - -C ~/priority-dev-vision/priority-dev; }"

# priority.yaml beside the store is the default config file of the host. The rename leaves no half file.
if [[ -n $config ]]; then
  ssh "$machine" 'state=~/priority-dev-vision/state; mkdir -p "$state" && cat >"$state/priority.yaml.new" && mv "$state/priority.yaml.new" "$state/priority.yaml"' <"$config"
fi

ssh "$machine" bash -s <<'REMOTE'
set -euo pipefail
root=$HOME/priority-dev-vision
exec 9>>"$root/on_start.lock"
if command -v flock >/dev/null; then flock 9; fi

# Let the host close its store before its tmux session goes.
host='web_page_host.ts --store'
pkill -TERM -f "$host" || true
for _ in {1..30}; do
  pgrep -f "$host" >/dev/null || break
  sleep 1
done
tmux kill-session -t priority-host 2>/dev/null || true

# A token that a TCP port served goes one time, before the first host on a socket starts. web.sock or the
# marker token-on-socket shows that this is done.
state=$root/state
mkdir -p "$state"
[[ -e $state/web.sock || -e $state/token-on-socket ]] || rm -f "$state/page-token"
touch "$state/token-on-socket"

# Without this marker on_start.sh installs again, so a changed lockfile takes effect.
rm -f "$root/priority-dev/node_modules/.package-lock.json"

hook=$HOME/.lightning_studio/on_start.sh
mkdir -p "${hook%/*}"
touch "$hook"
kept=$(mktemp)
# grep exits 1 when it keeps no line.
grep -vE '(studio_on_start|lightning_studio/on_start)\.sh' "$hook" >"$kept" || [[ $? == 1 ]]
echo 'bash "$HOME/priority-dev-vision/priority-dev/tools/machines/lightning_studio/on_start.sh"' >>"$kept"
cat "$kept" >"$hook"
rm "$kept"

# on_start.sh takes the lock itself.
exec 9>&-
# stdin holds the rest of this script, so on_start.sh must not read it.
bash "$root/priority-dev/tools/machines/lightning_studio/on_start.sh" </dev/null
REMOTE
