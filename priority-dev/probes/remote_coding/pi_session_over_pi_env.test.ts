import { PassThrough, Writable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEnv, opened, resetOpened } from "./test_support/fake_open_process.ts";
import { loadDescribeRpcEvent, loadJudgeRpcRunLog, loadSendSteer, loadStartRpcPi } from "./test_support/rpc_modules.ts";

// startRpcPi gets its process from pi-env `openProcess`. This fake starts no program and opens no connection.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	// A vi.mock factory runs before the static imports of this file, so it must load the fake itself.
	const { fakeOpenProcess } = await import("./test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

const SESSION_FILE = "/tmp/priority-dev-remote-coding/session.jsonl";

beforeEach(() => {
	resetOpened();
});

async function collect(events: AsyncIterable<object>): Promise<object[]> {
	const all: object[] = [];
	for await (const event of events) all.push(event);
	return all;
}

describe("startRpcPi, the Pi session on the second machine", () => {
	it("starts exactly one process through pi-env, on the connection and in the working directory of the env", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { env, connection } = fakeEnv("/work/box");
		await startRpcPi(env, SESSION_FILE);
		expect(opened.calls).toHaveLength(1);
		expect(opened.calls[0]?.connection).toBe(connection);
		expect(opened.calls[0]?.options.cwd).toBe("/work/box");
	});

	it("runs `pi --mode rpc --session <file>` as an argv, with no shell", async () => {
		const startRpcPi = await loadStartRpcPi();
		await startRpcPi(fakeEnv().env, SESSION_FILE);
		expect(opened.calls[0]?.options.argv).toEqual(["pi", "--mode", "rpc", "--session", SESSION_FILE]);
	});

	it("puts a wrapper command before the Pi arguments, and the extra arguments after them", async () => {
		const startRpcPi = await loadStartRpcPi();
		await startRpcPi(fakeEnv().env, SESSION_FILE, {
			command: ["sh", "-c", 'exec pi "$@"', "sh"],
			extraArgs: ["--provider", "ollama", "--model", "glm-5.4"],
		});
		expect(opened.calls[0]?.options.argv).toEqual([
			"sh", "-c", 'exec pi "$@"', "sh",
			"--mode", "rpc", "--session", SESSION_FILE,
			"--provider", "ollama", "--model", "glm-5.4",
		]);
	});

	it("passes the environment of the options to the process, and keeps the environment of the daemon", async () => {
		const startRpcPi = await loadStartRpcPi();
		await startRpcPi(fakeEnv().env, SESSION_FILE, { env: { OLLAMA_API_KEY: "not-a-real-key", PI_OFFLINE: "1" } });
		const options = opened.calls[0]?.options;
		expect(options?.env).toEqual({ OLLAMA_API_KEY: "not-a-real-key", PI_OFFLINE: "1" });
		expect(options?.inheritEnv, "inheritEnv false would drop PATH and HOME on the second machine").not.toBe(false);
	});

	it("adds no variable to the environment when the options name none", async () => {
		const startRpcPi = await loadStartRpcPi();
		await startRpcPi(fakeEnv().env, SESSION_FILE);
		expect(opened.calls[0]?.options.env ?? {}).toEqual({});
	});

	it("rejects with the error of openProcess when the process does not start", async () => {
		const startRpcPi = await loadStartRpcPi();
		opened.failWith = new Error("daemon released before the process operation");
		await expect(startRpcPi(fakeEnv().env, SESSION_FILE)).rejects.toThrow("daemon released before the process operation");
	});

	it("returns the pid and the exit promise of the process, and a stdin that is a Writable", async () => {
		const startRpcPi = await loadStartRpcPi();
		const pi = await startRpcPi(fakeEnv().env, SESSION_FILE);
		const started = opened.calls[0]?.process;
		expect(pi.stdin).toBeInstanceOf(Writable);
		expect(pi.pid).toBe(started?.pid);
		started?.exit(0);
		await expect(pi.exited).resolves.toBe(0);
	});

	it("writes what the host writes to stdin through to the process, in order", async () => {
		const startRpcPi = await loadStartRpcPi();
		const pi = await startRpcPi(fakeEnv().env, SESSION_FILE);
		pi.stdin.write('{"type":"get_state"}\n');
		pi.stdin.write('{"type":"prompt","message":"hi"}\n');
		await new Promise((resolve) => setImmediate(resolve));
		expect(opened.calls[0]?.process.written.join("")).toBe('{"type":"get_state"}\n{"type":"prompt","message":"hi"}\n');
	});

	it("closes the stdin of the process when the host ends its stdin, which is how Pi shuts down in order", async () => {
		const startRpcPi = await loadStartRpcPi();
		const pi = await startRpcPi(fakeEnv().env, SESSION_FILE);
		pi.stdin.end();
		await new Promise((resolve) => setImmediate(resolve));
		expect(opened.calls[0]?.process.stdinClosed).toBe(true);
		expect(opened.calls[0]?.process.closed, "ending stdin is an orderly stop, not a kill").toBe(false);
	});

	it("kills the process on close()", async () => {
		const startRpcPi = await loadStartRpcPi();
		const pi = await startRpcPi(fakeEnv().env, SESSION_FILE);
		pi.close();
		expect(opened.calls[0]?.process.closed).toBe(true);
	});
});

describe("the events of startRpcPi, the JSON lines of stdout", () => {
	it("yields one object for each JSON line, in order, and ends when the process exits", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		const process = opened.calls[0]?.process;
		process?.emitStdout('{"type":"agent_start"}\n{"type":"turn_start"}\n');
		process?.emitStdout('{"type":"agent_settled","aborted":false}\n');
		process?.exit(0);
		expect(await collect(events)).toEqual([{ type: "agent_start" }, { type: "turn_start" }, { type: "agent_settled", aborted: false }]);
	});

	it("keeps the lines that arrive before the reader starts", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		opened.calls[0]?.process.emitStdout('{"type":"agent_start"}\n');
		await new Promise((resolve) => setImmediate(resolve));
		opened.calls[0]?.process.emitStdout('{"type":"agent_end"}\n');
		opened.calls[0]?.process.exit(0);
		expect(await collect(events)).toEqual([{ type: "agent_start" }, { type: "agent_end" }]);
	});

	it("delivers a line to a reader that is already waiting for it", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		const iterator = events[Symbol.asyncIterator]();
		const first = iterator.next();
		setImmediate(() => opened.calls[0]?.process.emitStdout('{"type":"agent_start"}\n'));
		expect((await first).value).toEqual({ type: "agent_start" });
	});

	it("joins a line that arrives in several chunks", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		const process = opened.calls[0]?.process;
		process?.emitStdout('{"type":"agent_');
		process?.emitStdout('settled","abo');
		process?.emitStdout('rted":false}');
		process?.emitStdout("\n");
		process?.exit(0);
		expect(await collect(events)).toEqual([{ type: "agent_settled", aborted: false }]);
	});

	it("keeps a multi-byte character that a chunk boundary cuts in two", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		const bytes = new TextEncoder().encode('{"type":"message_update","text":"café ✓"}\n');
		const cut = bytes.indexOf(0xc3) + 1; // inside the two bytes of "é"
		const process = opened.calls[0]?.process;
		process?.emitStdout(bytes.slice(0, cut));
		process?.emitStdout(bytes.slice(cut));
		process?.exit(0);
		expect(await collect(events)).toEqual([{ type: "message_update", text: "café ✓" }]);
	});

	it("splits records on LF only, so U+2028 inside a JSON string does not end a record", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		const process = opened.calls[0]?.process;
		process?.emitStdout(`{"type":"message_update","text":"a\u2028b\u2029c"}\n`);
		process?.exit(0);
		expect(await collect(events)).toEqual([{ type: "message_update", text: "a\u2028b\u2029c" }]);
	});

	it("accepts CRLF line ends", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		opened.calls[0]?.process.emitStdout('{"type":"agent_start"}\r\n{"type":"agent_end"}\r\n');
		opened.calls[0]?.process.exit(0);
		expect(await collect(events)).toEqual([{ type: "agent_start" }, { type: "agent_end" }]);
	});

	it("skips noise: empty lines, text that is not JSON, and JSON that is not an object", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		const process = opened.calls[0]?.process;
		process?.emitStdout("npm warn exec The following package was not found\n");
		process?.emitStdout("\n");
		process?.emitStdout('{"type":"agent_start"}\n');
		process?.emitStdout("not json {\n");
		process?.emitStdout("42\n");
		process?.emitStdout('"a string"\n');
		process?.emitStdout("null\n");
		process?.emitStdout("[1,2]\n");
		process?.emitStdout('{"type":"agent_end"}\n');
		process?.exit(0);
		expect(await collect(events)).toEqual([{ type: "agent_start" }, { type: "agent_end" }]);
	});

	it("yields the response of a command like any other object", async () => {
		const startRpcPi = await loadStartRpcPi();
		const { events } = await startRpcPi(fakeEnv().env, SESSION_FILE);
		const response = { type: "response", command: "steer", success: true, data: { disposition: "queued" } };
		opened.calls[0]?.process.emitStdout(`${JSON.stringify(response)}\n`);
		opened.calls[0]?.process.exit(0);
		expect(await collect(events)).toEqual([response]);
	});
});

describe("sendSteer, the steer command on the stdin of Pi", () => {
	function capture(): { stdin: PassThrough; text: () => string; writes: () => number } {
		const stdin = new PassThrough();
		const chunks: Buffer[] = [];
		stdin.on("data", (chunk: Buffer) => chunks.push(chunk));
		return { stdin, text: () => Buffer.concat(chunks).toString("utf8"), writes: () => chunks.length };
	}
	const flush = () => new Promise((resolve) => setImmediate(resolve));

	it('writes exactly one JSON line, {"type":"steer","message":text}, ended by one LF', async () => {
		const sendSteer = await loadSendSteer();
		const { stdin, text } = capture();
		sendSteer(stdin, "Stop and do this instead");
		await flush();
		expect(text()).toBe('{"type":"steer","message":"Stop and do this instead"}\n');
	});

	it("writes the command in one write, so no other writer can cut into the line", async () => {
		const sendSteer = await loadSendSteer();
		const { stdin, writes } = capture();
		sendSteer(stdin, "one");
		await flush();
		expect(writes()).toBe(1);
	});

	it("keeps a text with a newline, a quote, a backslash, or U+2028 on one line", async () => {
		const sendSteer = await loadSendSteer();
		const message = 'line one\nline "two"\\ \u2028 end\r\n';
		const { stdin, text } = capture();
		sendSteer(stdin, message);
		await flush();
		const written = text();
		expect(written.endsWith("\n")).toBe(true);
		expect(written.slice(0, -1).includes("\n"), "a raw LF inside the record would split it in two").toBe(false);
		expect(JSON.parse(written)).toEqual({ type: "steer", message });
	});

	it("sends no field other than type and message, and no request id", async () => {
		const sendSteer = await loadSendSteer();
		const { stdin, text } = capture();
		sendSteer(stdin, "x");
		await flush();
		expect(Object.keys(JSON.parse(text()))).toEqual(["type", "message"]);
	});

	it("returns nothing, and does not end the stdin", async () => {
		const sendSteer = await loadSendSteer();
		const { stdin } = capture();
		expect(sendSteer(stdin, "x")).toBeUndefined();
		await flush();
		expect(stdin.writableEnded).toBe(false);
	});

	it("reaches the process when the stdin comes from startRpcPi", async () => {
		const startRpcPi = await loadStartRpcPi();
		const sendSteer = await loadSendSteer();
		const pi = await startRpcPi(fakeEnv().env, SESSION_FILE);
		sendSteer(pi.stdin, "use the second plan");
		await flush();
		expect(opened.calls[0]?.process.written.join("")).toBe('{"type":"steer","message":"use the second plan"}\n');
	});
});

describe("describeRpcEvent, the run log text of one Pi event", () => {
	it("says agent_settled with its aborted flag", async () => {
		const describeRpcEvent = await loadDescribeRpcEvent();
		expect(describeRpcEvent({ type: "agent_settled", aborted: false })).toBe("pi event: agent_settled aborted=false");
		expect(describeRpcEvent({ type: "agent_settled", aborted: true })).toBe("pi event: agent_settled aborted=true");
	});

	it("says the disposition of the response to a steer", async () => {
		const describeRpcEvent = await loadDescribeRpcEvent();
		expect(describeRpcEvent({ type: "response", command: "steer", success: true, data: { disposition: "queued" } })).toBe("pi steer response: disposition=queued");
		expect(describeRpcEvent({ type: "response", command: "steer", success: true, data: { disposition: "handled" } })).toBe("pi steer response: disposition=handled");
	});

	it("says rejected, with the error on one line, for a steer that failed", async () => {
		const describeRpcEvent = await loadDescribeRpcEvent();
		const failed = { type: "response", command: "steer", success: false, error: "Extension commands are not allowed\nuse prompt" };
		expect(describeRpcEvent(failed)).toBe("pi steer response: rejected: Extension commands are not allowed use prompt");
	});

	it("says the command and the success of any other response", async () => {
		const describeRpcEvent = await loadDescribeRpcEvent();
		expect(describeRpcEvent({ type: "response", command: "prompt", success: true, data: { disposition: "started" } })).toBe("pi response: prompt success=true");
		expect(describeRpcEvent({ type: "response", command: "get_state", success: false, error: "x" })).toBe("pi response: get_state success=false");
	});

	it("says the type of every other event, and unknown when there is no type", async () => {
		const describeRpcEvent = await loadDescribeRpcEvent();
		expect(describeRpcEvent({ type: "agent_end", messages: [], willRetry: false })).toBe("pi event: agent_end");
		expect(describeRpcEvent({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "x" } })).toBe("pi event: message_update");
		expect(describeRpcEvent({ note: "no type" })).toBe("pi event: unknown");
	});

	it("gives lines that judgeRpcRunLog reads, so the grammar has one source", async () => {
		const describeRpcEvent = await loadDescribeRpcEvent();
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const stamped = (event: object) => `2026-12-12T09:00:00.000Z ${describeRpcEvent(event)}`;
		const verdict = judgeRpcRunLog([
			stamped({ type: "agent_settled", aborted: false }),
			stamped({ type: "response", command: "steer", success: true, data: { disposition: "queued" } }),
		]);
		expect(verdict.agentSettledSeen).toBe(true);
		expect(verdict.steerDisposition).toBe("queued");
	});
});

describe("judgeRpcRunLog, the verdict of one Pi session run", () => {
	const at = (second: number) => `2026-12-12T09:00:${String(second).padStart(2, "0")}.000Z`;
	const line = (second: number, text: string) => `${at(second)} ${text}`;

	const SETTLED = line(10, "pi event: agent_settled aborted=false");
	const STEER_QUEUED = line(12, "pi steer response: disposition=queued");
	const DROP = line(20, "link drop: killed the pi-env ssh process pid 4242 while pi ran");
	const GONE = line(50, "pi process after link drop: gone after 31 s");
	const STILL = line(70, "pi process after link drop: still running after 45 s");
	const RESUMED = line(80, "pi restart on session file: path=/tmp/priority-dev-remote-coding/session.jsonl resumed=true");

	it("reads a full run in which the link drop killed Pi and the restart resumed the session", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		expect(judgeRpcRunLog([SETTLED, STEER_QUEUED, DROP, GONE, RESUMED])).toEqual({
			agentSettledSeen: true,
			steerDisposition: "queued",
			linkDropOutcome: "killed",
			linkDropSeconds: 31,
			restartResumedSession: true,
		});
	});

	it("reads a run in which Pi survived the link drop", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const verdict = judgeRpcRunLog([SETTLED, STEER_QUEUED, DROP, STILL, RESUMED]);
		expect(verdict.linkDropOutcome).toBe("survived");
		expect(verdict.linkDropSeconds).toBe(45);
	});

	it("says not_observed and false for an empty log", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		expect(judgeRpcRunLog([])).toEqual({
			agentSettledSeen: false,
			steerDisposition: "not_observed",
			linkDropOutcome: "not_observed",
			linkDropSeconds: null,
			restartResumedSession: false,
		});
	});

	it("keeps a fractional number of seconds", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const verdict = judgeRpcRunLog([DROP, line(40, "pi process after link drop: gone after 12.4 s")]);
		expect(verdict.linkDropSeconds).toBe(12.4);
	});

	it("does not count agent_end, or other events, as agent_settled", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const verdict = judgeRpcRunLog([line(1, "pi event: agent_start"), line(2, "pi event: agent_end"), line(3, "pi event: turn_end")]);
		expect(verdict.agentSettledSeen).toBe(false);
	});

	it("counts agent_settled with aborted=true as seen, because Pi did report it", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		expect(judgeRpcRunLog([line(10, "pi event: agent_settled aborted=true")]).agentSettledSeen).toBe(true);
	});

	it("reads the disposition handled", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		expect(judgeRpcRunLog([line(12, "pi steer response: disposition=handled")]).steerDisposition).toBe("handled");
	});

	it("reads a rejected steer", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		expect(judgeRpcRunLog([line(12, "pi steer response: rejected: Extension commands are not allowed")]).steerDisposition).toBe("rejected");
	});

	it("takes the first steer response when the log holds two", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const verdict = judgeRpcRunLog([STEER_QUEUED, line(13, "pi steer response: disposition=handled")]);
		expect(verdict.steerDisposition).toBe("queued");
	});

	it("says not_observed for a disposition that the grammar does not name", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		expect(judgeRpcRunLog([line(12, "pi steer response: disposition=started")]).steerDisposition).toBe("not_observed");
	});

	it("says not_observed when the link dropped but no line reads the Pi process afterwards", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const verdict = judgeRpcRunLog([SETTLED, DROP]);
		expect(verdict.linkDropOutcome).toBe("not_observed");
		expect(verdict.linkDropSeconds).toBeNull();
	});

	it("says not_observed when a Pi process line has no link drop before it", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const verdict = judgeRpcRunLog([SETTLED, GONE]);
		expect(verdict.linkDropOutcome).toBe("not_observed");
		expect(verdict.linkDropSeconds).toBeNull();
	});

	it("does not read the remote sleep line of the slice 4 probe as the Pi process", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const verdict = judgeRpcRunLog([DROP, line(40, "remote sleep after link drop: gone after 31 s")]);
		expect(verdict.linkDropOutcome).toBe("not_observed");
	});

	it("says false when the restart did not resume the session", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const empty = line(80, "pi restart on session file: path=/tmp/priority-dev-remote-coding/session.jsonl resumed=false");
		expect(judgeRpcRunLog([SETTLED, empty]).restartResumedSession).toBe(false);
	});

	it("ignores lines that it does not know", async () => {
		const judgeRpcRunLog = await loadJudgeRpcRunLog();
		const noise = [line(0, "probe started: machine=lightning"), "ExperimentalWarning: something", "", line(5, "poll sees nothing"), line(6, "pi event: message_update")];
		expect(judgeRpcRunLog([...noise, SETTLED, ...noise, STEER_QUEUED, DROP, ...noise, GONE, RESUMED])).toEqual({
			agentSettledSeen: true,
			steerDisposition: "queued",
			linkDropOutcome: "killed",
			linkDropSeconds: 31,
			restartResumedSession: true,
		});
	});
});
