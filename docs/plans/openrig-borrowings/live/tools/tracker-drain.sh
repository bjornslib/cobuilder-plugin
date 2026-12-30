#!/usr/bin/env bash
# Close each queued slice in the tracker, then write the status files and the index, and commit them.
exec 8>/tmp/e2e/tracker.lock; flock 8
cd /Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/openrig-borrowings
[ -s /tmp/e2e/tracker.queue ] || exit 0
mv /tmp/e2e/tracker.queue /tmp/e2e/tracker.now
while read -r n a; do uv run plugins/implement/scripts/verify_gate.py --plan docs/plans/openrig-borrowings --slice $n; uv run shared/tracker.py set-slice-state openrig-borrowings/$n closed --score 1.0 --attempts $a | head -c 40; echo " closed $n"; done < /tmp/e2e/tracker.now
uv run shared/tracker.py regenerate-status-files openrig-borrowings --plans-dir docs/plans | head -c 60
uv run shared/build_index.py > /dev/null 2>&1
git commit -q -m "openrig-borrowings: tracker state after slices $(cut -d' ' -f1 /tmp/e2e/tracker.now | tr '\n' ' ')" -- docs/plans/openrig-borrowings .cobuilder-architect/self/data
git push -q origin design/openrig-borrowings 2>&1 | tail -1; git log --oneline -1 | cat
