"""Test 4: sandboxed SIGKILL. Test 5: SIGTERM and stdin EOF during a tool call. Test 6: resume with the model gone."""
import json, os, signal, subprocess, time
import lab
from lab import Pi, new_job, entries, alive, requests, show

PI_PATH = lab.PI


class SandboxedPi(Pi):
    """The same pi, inside bwrap with the flags the launch script uses for process isolation."""

    def __init__(self, job):
        real = subprocess.Popen

        def wrapped(argv, **kwargs):
            bwrap = ["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp",
                     "--bind", job, job, "--chdir", f"{job}/work", "--unshare-pid", "--die-with-parent", "--"]
            return real(bwrap + argv, **kwargs)

        lab.subprocess.Popen = wrapped
        try:
            super().__init__(job)
        finally:
            lab.subprocess.Popen = real


job = new_job("sandbox")
pi = SandboxedPi(job)
pi.send(type="prompt", id="p1", message="LONG task please")
show("tool started (sandbox)", bool(pi.wait(lambda e: e.get("type") == "tool_execution_start")))
time.sleep(1)
show("processes that match the stale-stop pattern", "\n".join(line[:110] for line in alive(f"mode rpc --session {job}/session.jsonl")))
os.kill(pi.p.pid, signal.SIGKILL)
time.sleep(2)
show("shell still running after SIGKILL of bwrap", alive("sleep 25; echo finished"))
time.sleep(26)
show("the sandboxed command finished its work", os.path.exists(f"{job}/work/marker.txt"))

for how in ("SIGTERM", "EOF"):
    job = new_job(f"orderly-{how}")
    pi = Pi(job)
    pi.send(type="prompt", id="p1", message="LONG task please")
    pi.wait(lambda e: e.get("type") == "tool_execution_start")
    t0 = time.time()
    if how == "SIGTERM":
        os.kill(pi.p.pid, signal.SIGTERM)
    else:
        pi.p.stdin.close()
    try:
        pi.p.wait(timeout=60)
        show(f"{how}: exit after seconds, code", (round(time.time() - t0, 1), pi.p.returncode))
    except subprocess.TimeoutExpired:
        show(f"{how}: still running after 60 s", True)
        pi.p.kill()
    show(f"{how}: session entries", "\n".join(str(e) for e in entries(job)[3:]))

job = new_job("model")
pi = Pi(job)
pi.send(type="prompt", id="p1", message="hello")
pi.wait(lambda e: e.get("type") == "agent_settled")
pi.p.stdin.close()
pi.p.wait(timeout=20)
os.remove(f"{job}/agent/models.json")
for label, extra in (("no --model", ()), ("with --provider stub --model stub-model", ("--provider", "stub", "--model", "stub-model"))):
    pi = Pi(job, extra=extra)
    pi.send(type="get_state", id="g1")
    answer = pi.wait(lambda e: e.get("id") == "g1", 15)
    time.sleep(1)
    model = answer and answer["data"].get("model")
    show(f"resume with the model gone, {label}",
         {"model": model and f"{model['provider']}/{model['id']}", "exit": pi.p.poll(), "stderr": "".join(pi.err)[:200]})
    pi.p.kill()
