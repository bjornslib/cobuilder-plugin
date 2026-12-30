#!/usr/bin/env bash
# Live proof of slice 7: a start that lacks a name waits, the orchestrator does not retry it, and one press starts it.
set -u
W=/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees
export WT=$W/openrig-s7 PORT=62741 JOBS=s7held STORE_DIR=/tmp/e2e/live7held VAULT=e2e-vault
rm -rf $STORE_DIR; mkdir -p $STORE_DIR
/tmp/e2e/repo-host.sh > $STORE_DIR/host.log 2>&1 & pid=$!
trap 'kill $pid 2>/dev/null; wait $pid 2>/dev/null' EXIT
for i in $(seq 240); do grep -q "Open the web page" $STORE_DIR/host.log && break; kill -0 $pid 2>/dev/null || { cat $STORE_DIR/host.log; exit 1; }; sleep 1; done
A="/tmp/e2e/api.py $PORT"
echo "## $(date '+%F %T') the message names the scratch repo by its short name only"
$A say 'Start one team lead for my repository priority-dev-scratch (the owner is bjornslib): run git remote get-url origin, state the URL, and stop.' >/dev/null
for i in $(seq 40); do sleep 3; $A state | grep -q '^ITEM' && break; done
echo "-- item after $((i*3)) s"; $A state | grep -E '^(ITEM|LEAD)'
sleep 20
echo "## $(date '+%F %T') a second message while the item is open"
$A say 'What is the status?' >/dev/null; sleep 45
$A state | cut -c1-420
echo "start_team_lead calls before the press: $($A conv 1 2500 | grep -c "'toolName': 'start_team_lead'\|start_team_lead.*arguments")"
$A conv 1 1500 | grep start_team_lead | cut -c1-900
hash=$($A state | sed -n 's/^ITEM //p' | python3 -c 'import json,re,sys; print(re.search(r"\"actionHash\": \"([^\"]+)\"", sys.stdin.read())[1])')
echo "## $(date '+%F %T') press Allow"; $A press "$hash" allow
for i in $(seq 40); do sleep 4; $A state | grep -q 'priority-dev-scratch.git' && break; done; sleep 15
$A state | cut -c1-520
echo "## $(date '+%F %T') whole conversation"; $A conv 1 1200
