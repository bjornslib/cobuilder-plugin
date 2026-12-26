"""Mark a pi with an environment variable, SIGKILL it, then find every process of that team lead by the mark."""
import os, signal, subprocess, time
from lab import Pi, new_job, entries, show

MARK = "PRIORITY_TEAM_LEAD=team-lead-lab-1"


def marked():
    found = []
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            environ = open(f"/proc/{pid}/environ", "rb").read().split(b"\0")
            name = open(f"/proc/{pid}/cmdline", "rb").read().replace(b"\0", b" ").decode(errors="ignore")
        except OSError:
            continue
        if MARK.encode() in environ:
            found.append((int(pid), name.strip()[:60]))
    return found


os.environ["PRIORITY_TEAM_LEAD"] = "team-lead-lab-1"
job = new_job("marker")
pi = Pi(job)
del os.environ["PRIORITY_TEAM_LEAD"]
pi.send(type="prompt", id="p1", message="LONG task please")
pi.wait(lambda e: e.get("type") == "tool_execution_start")
time.sleep(1)
show("processes that carry the mark", marked())
os.kill(pi.p.pid, signal.SIGKILL)
time.sleep(1)
left = marked()
show("still carrying the mark after SIGKILL of pi", left)
for pid, _ in left:
    os.kill(pid, signal.SIGKILL)
time.sleep(1)
show("after the stop by mark", marked())
