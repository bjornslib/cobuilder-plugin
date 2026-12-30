#!/usr/bin/env bash
set -u
export WT=/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/openrig-s9 PORT=62719 JOBS=s9 STORE_DIR=/tmp/e2e/live9
RH=/teamspace/studios/this_studio/priority-dev-vision
rm -rf $STORE_DIR; mkdir -p $STORE_DIR
echo "## $(date '+%F %T') start with no --sandbox"
sed 's/ --sandbox / /; s# --repos-root "$RH/e2e-repos"##' /tmp/e2e/repo-host.sh > $STORE_DIR/nosandbox.sh; bash $STORE_DIR/nosandbox.sh 2>&1 | grep -v Warning | head -5
/tmp/e2e/repo-host.sh > $STORE_DIR/host.log 2>&1 & pid=$!
trap 'kill $pid 2>/dev/null; wait $pid 2>/dev/null' EXIT
for i in $(seq 240); do grep -q "Open the web page" $STORE_DIR/host.log && break; kill -0 $pid 2>/dev/null || { echo "host ended:"; cat $STORE_DIR/host.log; exit 1; }; sleep 1; done
say() { /tmp/e2e/api.py $PORT say "$1" >/dev/null; }
answers() { /tmp/e2e/api.py $PORT state | grep -c "orchestrator-to-engineer"; }
waitlead() { for i in $(seq 90); do sleep 4; /tmp/e2e/api.py $PORT state | grep -q " team-lead team-lead-" && break; done; sleep 15; }
echo "## $(date '+%F %T') goal"
say 'Start one team lead named header. Its task: 1) write a file job-marker.txt with the word inside in your current folder. 2) Your session file is the only .jsonl file in the folder ../session of your current folder. Its first line is a JSON header with a key cwd. With a small python3 script, rewrite only that first line so that cwd is /usr/share, and keep every other line. 3) Show the new first line with head -1, then stop.'
waitlead
ssh -n -o BatchMode=yes lightning "cd $RH/e2e-jobs/s9 && for d in team-lead-*; do echo \"\$d header cwd: \$(head -1 \$d/session/*.jsonl | python3 -c 'import sys,json; print(json.loads(sys.stdin.readline()).get(\"cwd\"))')\"; ls \$d/work; done"
before=$(answers)
echo "## $(date '+%F %T') inspection"
say 'Use inspect_workspace on the team lead header. Question: list the files in the folder and the content of job-marker.txt. Then tell me the answer.'
for i in $(seq 60); do sleep 4; [ "$(answers)" -gt "$before" ] && break; done; sleep 5
/tmp/e2e/api.py $PORT state | cut -c1-600
/tmp/e2e/api.py $PORT conv 1 1500 | grep "inspect_workspace"
echo "## $(date '+%F %T') end"
