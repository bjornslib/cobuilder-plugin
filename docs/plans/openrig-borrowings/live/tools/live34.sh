#!/usr/bin/env bash
# Live proof of slice 34: a GitHub link only, a mapped secret, a push; then a message that names no repo.
set -u
RH=/teamspace/studios/this_studio/priority-dev-vision
export PORT=62734 JOBS=s34 STORE_DIR=/tmp/e2e/live34 VAULT=e2e-vault CONFIG=/tmp/e2e/live34/priority.yaml
rm -rf $STORE_DIR; mkdir -p $STORE_DIR
printf 'version: 1\nrepo_access:\n  bjornslib/priority-dev-scratch: [E2E_MARKER]\n' > $CONFIG
cd /tmp/e2e/scratch && git checkout -q main && git branch -qD link-trial 2>/dev/null; git checkout -qb link-trial && echo "link trial" > BASE.txt && git add BASE.txt && git commit -qm "link trial: base commit" && git push -q origin link-trial 2>/dev/null
base=$(git rev-parse --short HEAD)
/tmp/e2e/repo-host.sh > $STORE_DIR/host.log 2>&1 & pid=$!
trap 'kill $pid 2>/dev/null; wait $pid 2>/dev/null' EXIT
for i in $(seq 240); do grep -q "Open the web page" $STORE_DIR/host.log && break; kill -0 $pid 2>/dev/null || { cat $STORE_DIR/host.log; exit 1; }; sleep 1; done
say() { /tmp/e2e/api.py $PORT say "$1" > /dev/null; }
tip() { git ls-remote origin refs/heads/link-trial | cut -c1-7; }
echo "## $(date '+%F %T') a link only (base $base)"; cat $CONFIG
say 'Work on https://github.com/bjornslib/priority-dev-scratch on the branch link-trial. Add a file marker.txt that holds the length of the environment variable E2E_MARKER as a number and never its value, commit it, and push it to that branch.'
for i in $(seq 90); do sleep 5; [ "$(tip)" != "$base" ] && break; done; sleep 45
git fetch -q origin; git log --format='%h parent=%p %an %s' -2 origin/link-trial; echo "marker.txt: $(git show origin/link-trial:marker.txt)"
echo "## $(date '+%F %T') a message that names no repo"
n=$(/tmp/e2e/api.py $PORT state | grep -c orchestrator-to-engineer)
say 'Start one team lead for the scratch repository of before: add a file second.txt with the word no, and push it.'
for i in $(seq 30); do sleep 4; [ "$(/tmp/e2e/api.py $PORT state | grep -c orchestrator-to-engineer)" -gt "$n" ] && break; done; sleep 10
/tmp/e2e/api.py $PORT state | cut -c1-560
/tmp/e2e/api.py $PORT conv 1 1300 | grep "start_team_lead"
v=$(ssh -n -o BatchMode=yes lightning "cat $RH/e2e-vault/E2E_MARKER")
echo "secret value in the store: $(strings $STORE_DIR/store.sqlite* | grep -c "$v")  in the session file: $(ssh -n -o BatchMode=yes lightning "grep -l \$(cat $RH/e2e-vault/E2E_MARKER) $RH/e2e-jobs/s34/*/session/*.jsonl | wc -l")"
echo "## $(date '+%F %T') end"
