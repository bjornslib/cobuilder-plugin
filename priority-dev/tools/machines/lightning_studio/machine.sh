# The Lightning studio facts of the idle guard: tools/idle_guard.sh sources this file.
# Each check returns 0 for in use and 1 for idle. A check that fails counts as in use.

machine_in_use() {
  ssh_in_use || editor_in_use || containers_run
}

# A hung command must not block the guard. A machine with no timeout command, as macOS, runs it unbounded.
bounded() {
  local seconds=$1
  shift
  if command -v timeout >/dev/null; then
    timeout "$seconds" "$@"
  else
    "$@"
  fi
}

stop_machine() {
  bounded 600 lightning studio stop
}

# sshd titles a session process "user@notty" or "user@pts/N[,pts/M]". A tunnel is titled "user" only.
ssh_in_use() {
  local session='^sshd(-session)?: [^ ]+@(notty|pts/[0-9]+(,pts/[0-9]+)*)$'
  local rows pid title ttys tty
  rows=$(ps -eo pid=,ppid=,args=) || return 0
  while read -r pid _ title; do
    [[ $title =~ $session ]] || continue
    ttys=${BASH_REMATCH[2]}
    if [[ $ttys == notty ]]; then
      # pgrep returns 1 only when the session runs no program.
      pgrep -P "$pid" >/dev/null
      (($? == 1)) || return 0
    else
      for tty in ${ttys//,/ }; do
        tty_used "${tty#pts/}" && return 0
      done
    fi
  done <<<"$rows"
  return 1
}

# Input changes the access time of a terminal, and output changes its modification time.
tty_used() {
  local minutes=$(((${PRIORITY_GUARD_TTY_IDLE_SECONDS:-1800} + 59) / 60))
  local used
  used=$(find "${PRIORITY_GUARD_PTS_DIR:-/dev/pts}/$1" -amin "-$minutes" -o -mmin "-$minutes") || return 0
  [[ -n $used ]]
}

# The browser editor answers {"status":"alive","lastHeartbeat":<ms>}. curl returns 7 when no editor listens.
editor_in_use() {
  local socket=${PRIORITY_GUARD_EDITOR_SOCKET:-/.sentinels/ide/code-server.sock}
  local reply
  reply=$(curl -s --max-time 10 --unix-socket "$socket" http://localhost/healthz) || {
    (($? != 7))
    return
  }
  [[ $reply =~ \"lastHeartbeat\":([0-9]+) ]] || return 0
  (($(date +%s) - BASH_REMATCH[1] / 1000 < ${PRIORITY_GUARD_EDITOR_IDLE_SECONDS:-600}))
}

# A docker that fails and names no container counts as idle. One that times out (124) counts as in use.
containers_run() {
  local ids
  ids=$(bounded 60 docker ps -q 2>/dev/null)
  (($? == 124)) || [[ -n $ids ]]
}
