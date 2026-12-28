#!/usr/bin/env bash
# Open the web page of the studio host from the laptop: start the studio when it does not run, wait for the host,
# forward a laptop port to its socket with ssh, and print the address. It stays while the tunnel lives.
# Usage: open.sh. PRIORITY_MACHINE names the ssh host (lightning), PRIORITY_STUDIO the studio (agencheck-voice),
# LIGHTNING_TEAMSPACE its teamspace (language-model), and PRIORITY_PAGE_PORT the laptop port (62600).
set -euo pipefail
machine=${PRIORITY_MACHINE:-lightning}
studio=${PRIORITY_STUDIO:-agencheck-voice}
port=${PRIORITY_PAGE_PORT:-62600}
pause=${PRIORITY_RETRY_PAUSE:-5}
tries=60
# `lightning studio start` has no --teamspace flag.
export LIGHTNING_TEAMSPACE=${LIGHTNING_TEAMSPACE:-language-model}

fail() {
  echo "open: $*" >&2
  exit 1
}

retry() {
  local try
  for ((try = 1; try < tries; try++)); do
    "$@" && return 0
    sleep "$pause"
  done
  "$@"
}

on_studio() {
  ssh -n -o BatchMode=yes -o ConnectTimeout=10 "$machine" "$1"
}

studio_status() {
  lightning studio get "$studio" --teamspace "$LIGHTNING_TEAMSPACE" -o 'template={{.status}}'
}

# A studio that is stopping refuses a start.
studio_has_stopped() {
  status=$(studio_status) || fail "cannot read the status of the studio $studio"
  [[ $status != stopping ]]
}

retry studio_has_stopped || fail "the studio $studio does not stop"
if [[ $status != running ]]; then
  echo "starting the studio $studio"
  lightning studio start "$studio"
fi

# The home folder of the studio, or "off" for a host that host.off turns off.
home=$(retry on_studio 'if [ -e ~/priority-dev-vision/state/host.off ]; then echo off; else echo "$HOME"; fi') ||
  fail "no ssh connection to $machine"
[[ $home != off ]] ||
  fail "the studio host is off. To turn it on: ssh $machine 'rm ~/priority-dev-vision/state/host.off', then run deploy.sh"
state=$home/priority-dev-vision/state
socket=$state/web.sock

retry on_studio "curl -sf -o /dev/null --max-time 5 --unix-socket '$socket' http://localhost/" ||
  fail "the host does not answer: see $state/host.log on the studio"
token=$(on_studio "cat '$state/page-token'")

# Another program on the port would answer for the page and get the token. curl returns 7 when nothing listens.
code=0
curl -s -o /dev/null --max-time 5 "http://127.0.0.1:$port/" || code=$?
((code == 7)) || fail "port $port is in use: stop the program that holds it, or set PRIORITY_PAGE_PORT"

# ControlPath=none: a shared ssh connection would keep the forward after this script ends.
ssh -N -o ExitOnForwardFailure=yes -o ControlPath=none -o ServerAliveInterval=30 \
  -L "127.0.0.1:$port:$socket" "$machine" &
tunnel=$!
trap 'kill "$tunnel" 2>/dev/null || true' EXIT

page_answers() {
  kill -0 "$tunnel" 2>/dev/null || fail "the tunnel ended"
  curl -sf -o /dev/null --max-time 5 "http://127.0.0.1:$port/"
}
retry page_answers || fail "the page does not answer through the tunnel"
kill -0 "$tunnel" 2>/dev/null || fail "the tunnel ended"

echo "Open the web page: http://127.0.0.1:$port/#token=$token"
echo "Ctrl-C closes the tunnel."
wait "$tunnel"
