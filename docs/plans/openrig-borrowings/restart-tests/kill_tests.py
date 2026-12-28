"""Test 1: SIGKILL during a tool call with a queued steer. Test 2: resume. Test 3: SIGKILL while text streams."""
import os, signal, time
from lab import Pi, new_job, entries, alive, requests, show

# 1. A run with a tool call, plus one steer queued while the tool runs.
job = new_job("tool")
pi = Pi(job)
pi.send(type="prompt", id="p1", message="LONG task please")
started = pi.wait(lambda e: e.get("type") == "tool_execution_start")
show("tool started", bool(started))
pi.send(type="prompt", id="s1", message="STEER-MARKER stop after the tests", streamingBehavior="steer")
answer = pi.wait(lambda e: e.get("type") == "response" and e.get("id") == "s1")
show("steer answer", answer and answer.get("data"))
show("shell running before the kill", len(alive("sleep 25; echo finished")))
os.kill(pi.p.pid, signal.SIGKILL)
time.sleep(2)
show("session entries after SIGKILL", "\n".join(str(e) for e in entries(job)))
show("steer text in the session file", "STEER-MARKER" in open(f"{job}/session.jsonl").read())
show("shell still running after the kill (no sandbox)", alive("sleep 25; echo finished"))
time.sleep(27)
show("the orphan command finished its work", os.path.exists(f"{job}/work/marker.txt"))

# 2. Resume the same session file.
before = len(requests())
pi = Pi(job)
pi.send(type="get_state", id="g1")
state = pi.wait(lambda e: e.get("id") == "g1")["data"]
show("state after resume", {k: state.get(k) for k in ("isStreaming", "messageCount", "pendingMessageCount")} | {"model": state["model"]["provider"] + "/" + state["model"]["id"]})
time.sleep(5)
show("model requests in 5 s with no prompt", len(requests()) - before)
pi.send(type="prompt", id="p2", message="continue")
pi.wait(lambda e: e.get("type") == "agent_settled")
sent = requests()[-1]["messages"]
show("what the model gets on the first prompt after resume",
     "\n".join(f"{m['role']}: {str(m.get('content'))[:90]!r}" + (f" tool_calls={[c['id'] for c in m['tool_calls']]}" if m.get("tool_calls") else "") for m in sent if m["role"] != "system"))
pi.p.stdin.close()
pi.p.wait(timeout=20)

# 3. SIGKILL while the model is still streaming text.
job = new_job("stream")
pi = Pi(job)
pi.send(type="prompt", id="p1", message="SLOW answer please")
pi.wait(lambda e: e.get("type") == "message_update" and "word3" in str(e))
os.kill(pi.p.pid, signal.SIGKILL)
time.sleep(2)
show("session entries after a kill during streaming", "\n".join(str(e) for e in entries(job)))
