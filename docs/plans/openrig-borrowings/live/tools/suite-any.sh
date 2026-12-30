#!/usr/bin/env bash
# suite-any.sh <worktree>: the whole durable suite on the first free machine, the Mac or the studio.
while :; do
  if flock -n /tmp/e2e/suite.lock true; then echo "on the Mac"; exec /tmp/e2e/suite.sh "$1"; fi
  if flock -n /tmp/e2e/suite-studio.lock true; then echo "on the studio (4 files need pi-subagents 0.27.0 or lsof and fail there: run them on the Mac)"; exec /tmp/e2e/suite-studio.sh "$1"; fi
  sleep 5
done
