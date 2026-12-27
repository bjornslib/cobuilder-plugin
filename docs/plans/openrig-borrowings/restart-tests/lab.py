"""Drive pi --mode rpc the way the route does, then kill it in different ways and look at what survives."""
import json, os, signal, subprocess, sys, tempfile, threading, time, shutil

# Job folders and the request log go here, never into the repo. Start stub.py with "$LAB_DIR/requests.jsonl".
ROOT = os.environ.get("LAB_DIR") or tempfile.mkdtemp(prefix="pi-lab-")
PI = os.environ.get("PI_BIN") or shutil.which("pi")
PORT = 8765


class Pi:
    def __init__(self, job, extra=("--provider", "stub", "--model", "stub-model")):
        env = dict(os.environ, HOME=f"{job}/work", PI_CODING_AGENT_DIR=f"{job}/agent",
                   NO_PROXY="127.0.0.1,localhost", no_proxy="127.0.0.1,localhost", PI_OFFLINE="1")
        self.p = subprocess.Popen([PI, "--mode", "rpc", "--session", f"{job}/session.jsonl", *extra], cwd=f"{job}/work",
                                  env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                  text=True, start_new_session=True)
        self.events = []
        self.err = []
        threading.Thread(target=self._read, daemon=True).start()
        threading.Thread(target=lambda: self.err.extend(self.p.stderr), daemon=True).start()

    def _read(self):
        for line in self.p.stdout:
            try:
                self.events.append(json.loads(line))
            except ValueError:
                pass

    def send(self, **command):
        self.p.stdin.write(json.dumps(command) + "\n")
        self.p.stdin.flush()

    def wait(self, test, seconds=30):
        end = time.time() + seconds
        while time.time() < end:
            for event in list(self.events):
                if test(event):
                    return event
            time.sleep(0.1)
        return None


def new_job(name, provider=True):
    job = f"{ROOT}/jobs/{name}"
    shutil.rmtree(job, ignore_errors=True)
    os.makedirs(f"{job}/work")
    os.makedirs(f"{job}/agent")
    if provider:
        models = {"providers": {"stub": {"baseUrl": f"http://127.0.0.1:{PORT}/v1", "api": "openai-completions", "apiKey": "x",
                                         "models": [{"id": "stub-model"}]}}}
        json.dump(models, open(f"{job}/agent/models.json", "w"))
    return job


def entries(job):
    out = []
    if not os.path.exists(f"{job}/session.jsonl"):
        return out
    for line in open(f"{job}/session.jsonl"):
        e = json.loads(line)
        m = e.get("message") or {}
        content = m.get("content")
        parts = [p.get("type") for p in content] if isinstance(content, list) else ([] if content is None else ["string"])
        out.append((e["type"], m.get("role"), parts, m.get("stopReason")))
    return out


def alive(pattern):
    run = subprocess.run(["pgrep", "-af", pattern], capture_output=True, text=True)
    return [line for line in run.stdout.splitlines() if "pgrep" not in line]


def requests():
    path = f"{ROOT}/requests.jsonl"
    return [json.loads(line) for line in open(path)] if os.path.exists(path) else []


def show(title, value):
    print(f"--- {title}\n{value}")
