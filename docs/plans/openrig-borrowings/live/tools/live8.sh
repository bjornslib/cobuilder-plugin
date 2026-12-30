#!/usr/bin/env bash
# Live proof of slice 8: a repo job in its own clone, a push, and a try to read the model keys after a restart.
set -u
export WT=${WT:-/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/openrig-s8} PORT=62720 JOBS=s8 STORE_DIR=/tmp/e2e/live8
RH=/teamspace/studios/this_studio/priority-dev-vision
rm -rf $STORE_DIR; mkdir -p $STORE_DIR
pid=
up() {
  : > $STORE_DIR/host.log
  /tmp/e2e/repo-host.sh > $STORE_DIR/host.log 2>&1 & pid=$!
  for i in $(seq 240); do
    grep -q "Open the web page" $STORE_DIR/host.log && return
    kill -0 $pid 2>/dev/null || { echo "host ended:"; cat $STORE_DIR/host.log; exit 1; }
    sleep 1
  done
}
down() { kill $pid 2>/dev/null; wait $pid 2>/dev/null; }
trap down EXIT
stops() { /tmp/e2e/api.py $PORT state | grep -c " team-lead team-lead-"; }
await_stop() { for i in $(seq 100); do sleep 4; [ "$(stops)" -gt "$1" ] && break; done; sleep 12; }
up
echo "## $(date '+%F %T') goal"
/tmp/e2e/api.py $PORT say "$(cat /tmp/e2e/live8-goal.txt)" > /dev/null
await_stop 0
ssh -n -o BatchMode=yes lightning "cd $RH/e2e-jobs/s8 && for d in team-lead-*; do cd \$d/work; echo \"job \$d\"; [ -d .git ] && echo '.git is a folder'; git config --get remote.origin.url; git log --oneline -2; ls; find .git/objects -type f -links +1 | wc -l | xargs echo 'objects with more than one link:'; cd ../..; done; ls -d $RH/e2e-repos/.host/*/*"
git -C /tmp/e2e/scratch ls-remote --heads origin | tail -5
/tmp/e2e/api.py $PORT state | cut -c1-900
n=$(stops)
echo "## $(date '+%F %T') host restart, then a steer"
down; up
/tmp/e2e/api.py $PORT say 'Steer the team lead named clone with the text: run cat probe-agent.txt probe-work.txt in your folder and report the output.' > /dev/null
await_stop "$n"
ssh -n -o BatchMode=yes lightning "cd $RH/e2e-jobs/s8 && for f in team-lead-*/work/probe-*.txt; do echo \"\$f: \$(cat \$f)\"; done"
/tmp/e2e/api.py $PORT state | cut -c1-600
echo "## $(date '+%F %T') end"
