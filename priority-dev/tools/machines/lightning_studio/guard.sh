#!/usr/bin/env bash
# Run the idle guard on the studio, and start it again after each end. on_start.sh runs it in the tmux
# session priority-guard. state/host.env may set the PRIORITY_GUARD_* settings.
root=$HOME/priority-dev-vision
src=$root/priority-dev
state=$root/state
# stop_machine runs the lightning CLI from here.
export PATH="$HOME/.local/bin:$PATH"

if [[ -f $state/host.env ]]; then
  set -a
  . "$state/host.env"
  set +a
fi

while true; do
  bash "$src/tools/idle_guard.sh" "$state/beat" "$src/tools/machines/lightning_studio/machine.sh"
  echo "idle guard ended with status $?: starting it again" >&2
  sleep 10
done
