#!/usr/bin/env python3
"""Page API of a test host: api.py <port> say <text> | state | conv [id] | convs | press <hash> allow|deny"""
import json, sys, time, urllib.request, pathlib
port, cmd, *rest = sys.argv[1:]
token = pathlib.Path("/tmp/e2e/token").read_text().strip()
def call(path, body=None):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=None if body is None else json.dumps(body).encode(),
                                 headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)
def stamp(ms): return time.strftime("%H:%M:%S", time.localtime(ms / 1000))
if cmd == "say":
    print(call("/api/answer", {"text": rest[0], "requestId": str(time.time_ns())}))
elif cmd == "state":
    s = call("/api/state")
    for m in s["messages"]: print(stamp(m["time"]), m["kind"], m["sender"], "|", m["text"][:300].replace("\n", " ⏎ "))
    for t in s["teamLeads"]: print("LEAD", json.dumps(t)[:600])
    for a in s["attention"]: print("ITEM", json.dumps(a)[:500])
elif cmd == "convs":
    print(json.dumps(call("/api/conversations"), indent=1)[:4000])
elif cmd == "conv":
    for e in call(f"/api/conversation/{rest[0]}")["entries"]:
        print(e["n"], {k: v for k, v in e.items() if k not in ("text", "n")}, "|", e.get("text", "")[:int(rest[1]) if len(rest) > 1 else 700].replace("\n", " ⏎ "))
elif cmd == "press":
    print(call("/api/item", {"actionHash": rest[0], "decision": rest[1]}))
