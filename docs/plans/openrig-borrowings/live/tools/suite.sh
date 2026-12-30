#!/usr/bin/env bash
# suite.sh <worktree>: the whole durable suite, one run at a time on this Mac. Files that fail run again alone.
exec 9>/tmp/e2e/suite.lock; flock 9
cd "$1/priority-dev" || exit 1
log=$(mktemp /tmp/e2e/suite.XXXXXX)
npm test --workspace=priority-dev-durable-host > "$log" 2>&1
grep -E "^ +(Tests|Test Files)" "$log"
files=$(grep -oE "FAIL +hosts/durable/[^ ]+\.test\.ts" "$log" | sed -E 's#FAIL +hosts/durable/##' | sort -u)
[ -z "$files" ] && { echo "all passed (log $log)"; exit 0; }
echo "failed in the whole run, now alone:"
for f in $files; do
  npm test --workspace=priority-dev-durable-host -- "$f" > "$log.one" 2>&1 && echo "  passes alone: $f" || { echo "  FAILS alone: $f"; grep -E "FAIL|Error:" "$log.one" | sort -u | head -20; }
done
