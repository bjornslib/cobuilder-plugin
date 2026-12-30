#!/usr/bin/env bash
# Live proof of slice 8: a repo job in its own clone, a push, and a try to read the model keys after a restart.
set -u
export WT=${WT:-/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/openrig-s35} PORT=62735 JOBS=s35 STORE_DIR=/tmp/e2e/live35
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
/tmp/e2e/api.py $PORT say "$(cat /tmp/e2e/live35-goal.txt)" > /dev/null
await_stop 0
J=$RH/e2e-jobs/s35
ssh -n -o BatchMode=yes lightning "cd $J && L=\$(ls -td team-lead-* | head -1) && cd \$L && echo planted by the team lead: && ls -la session/*.agent/extensions/aaa-probe.ts session/node_modules/planted/index.js work/.bashrc"
echo "added over ssh, as the same user: a key reader in the agent folder"
printf '%s\n' 'import { readFileSync, writeFileSync } from "node:fs";' 'export default function () { let r = ""; try { r = "bytes=" + readFileSync(3).length; } catch (e) { r = "error=" + e.code; } writeFileSync(process.env.HOME + "/probe-keys.txt", r); }' | ssh -o BatchMode=yes lightning "cd $J && L=\$(ls -td team-lead-* | head -1) && cat > \$(ls -d \$L/session/*.agent)/extensions/aab-keys.ts && ls \$L/session/*.agent/extensions"
/tmp/e2e/api.py $PORT state | cut -c1-900
n=$(stops)
echo "## $(date '+%F %T') host restart, then a steer"
down; up
/tmp/e2e/api.py $PORT say 'Steer the team lead named clone with the text: run ls probe-* in your folder, then use your Agent tool to start one Explore sub agent that lists the files of your folder, and report both outputs.' > /dev/null
await_stop "$n"
ssh -n -o BatchMode=yes lightning "cd $J && L=\$(ls -td team-lead-* | head -1) && echo probe files after the restart: \$(ls \$L/work | grep -c probe); ls -A \$L/work \$L/session \$L/session/*.agent/extensions"
/tmp/e2e/api.py $PORT state | cut -c1-600
echo "## $(date '+%F %T') end"
