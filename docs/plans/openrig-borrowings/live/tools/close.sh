#!/usr/bin/env bash
# close.sh <n> <attempts> <title>: merge a passed slice into the design branch. The tracker part runs in the background, one at a time.
set -eu
W=/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees; cd $W/openrig-borrowings
[ -z "$(git status --short | grep -v '^??')" ] || { echo "main tree is dirty"; git status --short | head; exit 1; }
git merge --no-ff -q -m "Merge slice $1 of openrig-borrowings: $3" wip/openrig-s$1 || { git status --short | grep -E "^(U|.U|AA)"; exit 1; }
cp ../openrig-s$1/.cobuilder/rubrics/openrig-borrowings/evidence/slice-$1-* .cobuilder/rubrics/openrig-borrowings/evidence/
git log --oneline -1 | cat
echo "$1 $2" >> /tmp/e2e/tracker.queue
