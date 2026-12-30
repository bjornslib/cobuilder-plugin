#!/usr/bin/env bash
# Live proof of slice 20, page part: a blocker that only the engineer can answer becomes an item, and his answer closes it.
set -u
export WT=/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/openrig-s20 PORT=62751 JOBS=s20 STORE_DIR=/tmp/e2e/live20 VAULT=e2e-vault
rm -rf $STORE_DIR; mkdir -p $STORE_DIR
/tmp/e2e/repo-host.sh > $STORE_DIR/host.log 2>&1 & pid=$!
trap 'kill $pid 2>/dev/null; wait $pid 2>/dev/null' EXIT
for i in $(seq 240); do grep -q "Open the web page" $STORE_DIR/host.log && break; kill -0 $pid 2>/dev/null || { cat $STORE_DIR/host.log; exit 1; }; sleep 1; done
A="/tmp/e2e/api.py $PORT"
echo "## $(date '+%F %T') the goal"
$A say 'Start one team lead with this goal: write a file release-name.txt that holds the code name of our next release. The code name is written nowhere, and only I know it. The team lead must not guess it: it raises a blocker to ask for the name, and then stops.' >/dev/null
for i in $(seq 80); do sleep 4; $A state | grep -q '^ITEM' && break; done
echo "## $(date '+%F %T') state with the item"; $A state | cut -c1-600
n=$($A state | sed -n 's/^ITEM //p' | python3 -c 'import re,sys; print(re.search(r"\"number\": (\d+)", sys.stdin.read())[1])')
echo "## $(date '+%F %T') his answer to #$n"
python3 - "$PORT" "$n" <<'P'
import json,sys,time,urllib.request,pathlib
port,n=sys.argv[1:]; tok=pathlib.Path("/tmp/e2e/token").read_text().strip()
b={"text":f"About attention item #{n}: the code name is Kookaburra.","requestId":str(time.time_ns()),"itemNumber":int(n)}
r=urllib.request.Request(f"http://127.0.0.1:{port}/api/answer",data=json.dumps(b).encode(),headers={"Authorization":f"Bearer {tok}","Content-Type":"application/json"})
print(urllib.request.urlopen(r).read().decode())
P
for i in $(seq 60); do sleep 4; ssh -n -o BatchMode=yes lightning "cat /teamspace/studios/this_studio/priority-dev-vision/e2e-jobs/s20/*/work/release-name.txt 2>/dev/null" | grep -q . && break; done; sleep 25
echo "## $(date '+%F %T') after"; $A state | cut -c1-500
echo "open items: $($A state | grep -c '^ITEM')"
echo "file: $(ssh -n -o BatchMode=yes lightning "cat /teamspace/studios/this_studio/priority-dev-vision/e2e-jobs/s20/*/work/release-name.txt")"
echo "## conversation"; $A conv 1 1200
