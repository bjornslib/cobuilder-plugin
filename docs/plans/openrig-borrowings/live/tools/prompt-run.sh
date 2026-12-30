#!/usr/bin/env bash
# prompt-run.sh <name> <message> <A|B>: one fresh host, one message, then the outcome.
set -u
d=/tmp/e2e/$1; rm -rf "$d"; mkdir -p "$d"
STORE_DIR=$d /tmp/e2e/repo-host.sh > "$d/host.log" 2>&1 &
pid=$!
trap 'kill $pid 2>/dev/null; wait $pid 2>/dev/null' EXIT
for i in $(seq 240); do grep -q "Open the web page" "$d/host.log" && break; sleep 1; done
base=$(git -C /tmp/e2e/scratch ls-remote origin refs/heads/retest-base | cut -c1-7)
/tmp/e2e/api.py 62718 say "$2" >/dev/null
for i in $(seq 100); do
  sleep 5
  if [ "$3" = A ]; then /tmp/e2e/api.py 62718 state | grep -q "orchestrator-to-engineer" && { sleep 25; break; }
  else now=$(git -C /tmp/e2e/scratch ls-remote origin refs/heads/retest-base | cut -c1-7); [ "$now" != "$base" ] && { sleep 40; break; }; fi
done
echo "== $1 (base $base, now $(git -C /tmp/e2e/scratch ls-remote origin refs/heads/retest-base | cut -c1-7))"
/tmp/e2e/api.py 62718 state | cut -c1-420
/tmp/e2e/api.py 62718 conv 1 900 | grep -E "'tool': 'start_team_lead'" | grep tool-call | head -2
