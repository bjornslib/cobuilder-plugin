"""A local OpenAI-compatible stub. It logs each request body and answers by script."""
import json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOG = sys.argv[2]


def chunk(delta, finish=None):
    return {"id": "c", "object": "chat.completion.chunk", "created": 0, "model": "stub-model",
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}


def text_of(content):
    if isinstance(content, str):
        return content
    return " ".join(part.get("text", "") for part in content or [] if isinstance(part, dict))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_events(self, events, pause=0.0):
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.end_headers()
        for event in events:
            self.wfile.write(f"data: {json.dumps(event)}\n\n".encode())
            self.wfile.flush()
            time.sleep(pause)
        self.wfile.write(b"data: [DONE]\n\n")

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        with open(LOG, "a") as log:
            log.write(json.dumps(body) + "\n")
        last = body["messages"][-1]
        said = text_of(last.get("content"))
        if last["role"] == "user" and "LONG" in said:
            call = {"index": 0, "id": "call_1", "type": "function",
                    "function": {"name": "bash", "arguments": json.dumps({"command": "sleep 25; echo finished > marker.txt"})}}
            return self.send_events([chunk({"role": "assistant", "tool_calls": [call]}), chunk({}, "tool_calls")])
        if last["role"] == "user" and "SLOW" in said:
            words = [chunk({"role": "assistant", "content": f"word{i} "}) for i in range(40)]
            return self.send_events(words + [chunk({}, "stop")], pause=0.5)
        return self.send_events([chunk({"role": "assistant", "content": "ok"}), chunk({}, "stop")])


ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
