#!/usr/bin/env bash
# Keep the Lightning studio of priority-dev awake while a process runs.
# Usage: studio_keepalive.sh <pid> [seconds]
# The studio stops after 10 minutes with no connection, and that wipes its memory. This holds one ssh
# session open, opens it again when it drops, and keeps the Mac from sleep. It never starts a stopped studio.
# It ends with <pid>, or after <seconds> (default 8 hours), so a forgotten host does not hold the studio for ever.
set -uo pipefail
pid=${1:?usage: studio_keepalive.sh <pid> [seconds]}
seconds=${2:-28800}
machine=${PROBE_MACHINE:-lightning}
pause=${KEEPALIVE_PAUSE:-20}

# -w follows this script, so the Mac may sleep again when it ends. A closed lid still puts the Mac to sleep.
if command -v caffeinate >/dev/null; then caffeinate -is -w $$ & fi

while kill -0 "$pid" 2>/dev/null && ((SECONDS < seconds)); do
  ssh -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 "$machine" 'sleep 60' >/dev/null 2>&1 || sleep "$pause"
done
