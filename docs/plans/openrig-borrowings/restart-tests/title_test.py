"""Does the pi process still show its command line, and does an orderly shutdown stop the shell command?"""
import os, signal, subprocess, time
from lab import Pi, new_job, alive, show

job = new_job("title")
pi = Pi(job)
pi.send(type="prompt", id="p1", message="LONG task please")
pi.wait(lambda e: e.get("type") == "tool_execution_start")
show("ps line of the pi process", subprocess.run(["ps", "-o", "pid=,args=", "-p", str(pi.p.pid)], capture_output=True, text=True).stdout.strip())
show("matches for 'mode rpc --session <file>'", alive(f"mode rpc --session {job}/session.jsonl"))
show("matches for the session file path", alive(f"{job}/session.jsonl"))
show("environment of pi holds the job folder", job in open(f"/proc/{pi.p.pid}/environ", "rb").read().decode(errors="ignore"))
pi.p.stdin.close()
pi.p.wait(timeout=20)
time.sleep(1)
show("shell still running after the orderly shutdown", alive("sleep 25; echo finished"))
time.sleep(26)
show("the command finished after the orderly shutdown", os.path.exists(f"{job}/work/marker.txt"))
