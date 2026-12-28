#!/usr/bin/env bash
# Stop the machine when the beat file of the host is old and nobody else uses the machine.
# Usage: idle_guard.sh <beat-file> <machine-file>
# The machine file is bash with two functions. machine_in_use returns 0 for in use and 1 for idle, and each
# other status keeps the machine up. stop_machine stops the machine.
set -u
beat=$1
. "$2"
beat_limit=${PRIORITY_GUARD_BEAT_SECONDS:-300}
uptime_limit=${PRIORITY_GUARD_UPTIME_SECONDS:-900}
pause=${PRIORITY_GUARD_PAUSE_SECONDS:-60}
settle=${PRIORITY_GUARD_SETTLE_SECONDS:-30}
uptime_file=${PRIORITY_GUARD_UPTIME_FILE:-/proc/uptime}
host='web_page_host.ts --store'

started_long_ago() {
  local up
  read -r up _ <"$uptime_file" || return 1
  ((${up%.*} > uptime_limit))
}

# A missing file is old. A file whose time cannot be read is not.
beat_old() {
  [[ -e $beat ]] || return 0
  local written
  written=$(date -r "$beat" +%s) || return 1
  (($(date +%s) - written > beat_limit))
}

# Let the host close its store. A host that never ends does not keep the machine up.
end_host() {
  pkill -TERM -f "$host" || true
  for _ in {1..30}; do
    pgrep -f "$host" >/dev/null || break
    sleep 1
  done
}

while true; do
  if started_long_ago && beat_old; then
    machine_in_use
    if (($? == 1)); then
      end_host
      sleep "$settle"
      stop_machine || echo "idle guard: the stop failed" >&2
    fi
  fi
  sleep "$pause"
done
