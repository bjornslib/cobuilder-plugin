import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEnv, opened, resetOpened, type FakeRpcProcess } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { loadCreateRpcTeamLeadRoute, type TeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// The route gets its Pi process from pi-env `openProcess`. This fake starts no program and opens no connection.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	// A vi.mock factory runs before the static imports of this file, so it must load the fake itself.
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

const SESSION_DIR = "/tmp/priority-dev/sessions";
const SETTLED = '{"type":"agent_settled","aborted":false}\n';
// A steer is a prompt with streamingBehavior steer: Pi starts a run with it at a stop, and queues it as a steer during a run.
const STEER_STARTED = '{"type":"response","command":"prompt","success":true,"data":{"disposition":"started"}}\n';
const STEER_QUEUED = '{"type":"response","command":"prompt","success":true,"data":{"disposition":"queued"}}\n';
const STEER_HANDLED = '{"type":"response","command":"prompt","success":true,"data":{"disposition":"handled"}}\n';
const STEER_REJECTED = '{"type":"response","command":"prompt","success":false,"error":"prompt rejected"}\n';

beforeEach(() => {
	resetOpened();
});

/** A route on a fake pi-env, with a `leafId` that gives leaf-1, leaf-2, ... for each call. */
async function makeRoute() {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	const { env, connection } = fakeEnv("/work/box");
	const leafCalls: string[] = [];
	const route = createRpcTeamLeadRoute({
		env,
		sessionDir: SESSION_DIR,
		leafId: async (sessionFile) => {
			leafCalls.push(sessionFile);
			return `leaf-${leafCalls.length}`;
		},
	});
	const stops: { childId: string; leafId: string }[] = [];
	route.onStop(async (stop) => {
		stops.push(stop);
	});
	return { route, env, connection, leafCalls, stops };
}

/** The JSON lines that the host wrote to the stdin of one fake process, in order. */
const linesWritten = (process: FakeRpcProcess): Record<string, unknown>[] =>
	process.written
		.join("")
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as Record<string, unknown>);

const processOf = (index: number): FakeRpcProcess => {
	const call = opened.calls[index];
	if (call === undefined) throw new Error(`no process ${index} was opened`);
	return call.process;
};

const settle = (ms: number) => {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, ms);
	return promise;
};

const stopCount = (stops: unknown[]) => async () => stops.length;
const reached = (n: number) => (count: number) => count >= n;

/** The steer lines that the host wrote to one fake process: prompt lines with streamingBehavior steer. */
const steerLines = (process: FakeRpcProcess) => linesWritten(process).filter((line) => line.type === "prompt" && line.streamingBehavior === "steer");

/** The answer of a steer, or "no answer" when the route gives none in `ms`. */
const answerOf = (sent: Promise<string>, ms = 1000) => Promise.race([sent, settle(ms).then(() => "no answer")]);

describe("start", () => {
	it("starts one Pi process through pi-env, on the connection and in the working directory of the env", async () => {
		const { route, connection } = await makeRoute();
		await route.start("Fix the reader");
		expect(opened.calls).toHaveLength(1);
		expect(opened.calls[0]?.connection).toBe(connection);
		expect(opened.calls[0]?.options.cwd).toBe("/work/box");
	});

	it("runs `pi --mode rpc --session <file>` as an argv, with no shell", async () => {
		const { route } = await makeRoute();
		const { sessionFile } = await route.start("Fix the reader");
		const argv = opened.calls[0]?.options.argv ?? [];
		expect(argv[0]).toBe("pi");
		const at = argv.indexOf("--mode");
		expect(argv.slice(at, at + 4)).toEqual(["--mode", "rpc", "--session", sessionFile]);
	});

	it("passes `piArgs` to a team lead that starts with no launch", async () => {
		const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
		const { env } = fakeEnv("/work/box");
		const route = createRpcTeamLeadRoute({ env, sessionDir: SESSION_DIR, leafId: async () => "leaf-1", piArgs: ["--provider", "openrouter", "--model", "a/b"] });
		const { sessionFile } = await route.start("Fix the reader");
		expect(opened.calls[0]?.options.argv).toEqual(["pi", "--mode", "rpc", "--session", sessionFile, "--provider", "openrouter", "--model", "a/b"]);
	});

	it("gives a child id and a session file in the session folder, one pair for each team lead", async () => {
		const { route } = await makeRoute();
		const first = await route.start("Task one");
		const second = await route.start("Task two");
		expect(first.childId.length).toBeGreaterThan(0);
		expect(first.sessionFile.startsWith(`${SESSION_DIR}/`)).toBe(true);
		expect(first.sessionFile.endsWith(".jsonl")).toBe(true);
		expect(second.childId).not.toBe(first.childId);
		expect(second.sessionFile).not.toBe(first.sessionFile);
		expect(opened.calls).toHaveLength(2);
	});

	it("sends the task as one prompt line on stdin", async () => {
		const { route } = await makeRoute();
		await route.start('Fix the reader, "quickly"\nthen run the tests');
		expect(linesWritten(processOf(0))).toEqual([{ type: "prompt", message: 'Fix the reader, "quickly"\nthen run the tests' }]);
	});

	it("rejects with the error of openProcess when the process does not start", async () => {
		const { route } = await makeRoute();
		opened.failWith = new Error("daemon released before the process operation");
		await expect(route.start("Fix the reader")).rejects.toThrow("daemon released before the process operation");
	});
});

describe("onStop", () => {
	it("calls the stop handler once when Pi reports agent_settled, with the child id and the leaf of the session file", async () => {
		const { route, leafCalls, stops } = await makeRoute();
		const { childId, sessionFile } = await route.start("Fix the reader");
		processOf(0).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(1));
		await settle(100);
		expect(stops).toEqual([{ childId, leafId: "leaf-1" }]);
		expect(leafCalls).toEqual([sessionFile]);
	});

	it("does not call the handler for other events, for responses, or for noise on stdout", async () => {
		const { route, stops } = await makeRoute();
		await route.start("Fix the reader");
		const pi = processOf(0);
		pi.emitStdout('{"type":"response","command":"prompt","success":true,"data":{"disposition":"started"}}\n');
		pi.emitStdout('{"type":"agent_start"}\nnot json at all\n{"type":"agent_end","messages":[]}\n');
		await settle(150);
		expect(stops).toHaveLength(0);
		pi.emitStdout('{"type":"agent_end","messages":[]}\n');
		pi.emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(1));
		await settle(100);
		expect(stops).toHaveLength(1);
	});

	it("reads an event that arrives in two chunks", async () => {
		const { route, stops } = await makeRoute();
		await route.start("Fix the reader");
		processOf(0).emitStdout('{"type":"agent_set');
		processOf(0).emitStdout('tled","aborted":false}\n');
		await waitUntil(stopCount(stops), reached(1));
		await settle(100);
		expect(stops).toHaveLength(1);
	});

	it("calls the handler once for each agent_settled, in order, with the newest leaf each time", async () => {
		const { route, stops } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		processOf(0).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(1));
		processOf(0).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(2));
		await settle(100);
		expect(stops).toEqual([
			{ childId, leafId: "leaf-1" },
			{ childId, leafId: "leaf-2" },
		]);
	});

	it("tells the stops of two team leads apart", async () => {
		const { route, stops } = await makeRoute();
		const first = await route.start("Task one");
		const second = await route.start("Task two");
		processOf(1).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(1));
		await settle(100);
		expect(stops.map((stop) => stop.childId)).toEqual([second.childId]);
		expect(stops.map((stop) => stop.childId)).not.toContain(first.childId);
	});
});

describe("steer", () => {
	it("writes one JSON line, {type: prompt, message: text, streamingBehavior: steer}, to the stdin of the team lead", async () => {
		const { route } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		const text = 'Use the session store.\nSay "done" when it passes. Ünïcödé 日本語';
		const sent = route.steer(childId, text);
		await waitUntil(async () => processOf(0).written.length, reached(2));
		processOf(0).emitStdout(STEER_QUEUED);
		await answerOf(sent);
		expect(processOf(0).written.slice(1)).toEqual([`${JSON.stringify({ type: "prompt", message: text, streamingBehavior: "steer" })}\n`]);
	});

	it("answers queued when Pi starts a run with the steer, as it does at a stop", async () => {
		const { route } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		const sent = route.steer(childId, "Run the tests again.");
		await waitUntil(async () => processOf(0).written.length, reached(2));
		processOf(0).emitStdout(STEER_STARTED);
		expect(await answerOf(sent)).toBe("queued");
	});

	it("answers queued when Pi queues the steer during a run", async () => {
		const { route } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		const sent = route.steer(childId, "Run the tests again.");
		await waitUntil(async () => processOf(0).written.length, reached(2));
		processOf(0).emitStdout(STEER_QUEUED);
		expect(await answerOf(sent)).toBe("queued");
	});

	it("answers only when Pi answers", async () => {
		const { route } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		let answered = false;
		const sent = route.steer(childId, "Run the tests again.").then((result) => {
			answered = true;
			return result;
		});
		await settle(150);
		expect(answered).toBe(false);
		processOf(0).emitStdout(STEER_QUEUED);
		expect(await answerOf(sent)).toBe("queued");
	});

	it("does not take the response to the task prompt, which came before the steer, as the answer of the steer", async () => {
		const { route } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		processOf(0).emitStdout(STEER_STARTED);
		const sent = route.steer(childId, "Run the tests again.");
		expect(await answerOf(sent, 150)).toBe("no answer");
		processOf(0).emitStdout(STEER_REJECTED);
		expect(await answerOf(sent)).toBe("refused");
	});

	it("answers refused when Pi rejects the steer", async () => {
		const { route } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		const sent = route.steer(childId, "Run the tests again.");
		await waitUntil(async () => processOf(0).written.length, reached(2));
		processOf(0).emitStdout(STEER_REJECTED);
		expect(await answerOf(sent)).toBe("refused");
	});

	it("answers refused when Pi gives another disposition, such as handled", async () => {
		const { route } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		const sent = route.steer(childId, "Run the tests again.");
		await waitUntil(async () => processOf(0).written.length, reached(2));
		processOf(0).emitStdout(STEER_HANDLED);
		expect(await answerOf(sent)).toBe("refused");
	});

	it("answers refused when the Pi process ends before it answers, and refuses a later steer without a write", async () => {
		const { route } = await makeRoute();
		const { childId } = await route.start("Fix the reader");
		const sent = route.steer(childId, "Run the tests again.");
		await waitUntil(async () => processOf(0).written.length, reached(2));
		processOf(0).exit(0);
		expect(await answerOf(sent)).toBe("refused");
		expect(await answerOf(route.steer(childId, "Again."))).toBe("refused");
		expect(steerLines(processOf(0))).toHaveLength(1);
	});

	it("sends to the process of the named team lead only", async () => {
		const { route } = await makeRoute();
		await route.start("Task one");
		const second = await route.start("Task two");
		const sent = route.steer(second.childId, "Only for two.");
		await waitUntil(async () => processOf(1).written.length, reached(2));
		processOf(1).emitStdout(STEER_QUEUED);
		await answerOf(sent);
		expect(steerLines(processOf(0))).toHaveLength(0);
		expect(steerLines(processOf(1))).toHaveLength(1);
	});

	it("answers refused for an unknown team lead, and writes nothing", async () => {
		const { route } = await makeRoute();
		await route.start("Fix the reader");
		expect(await answerOf(route.steer("team-lead-unknown", "Hello"))).toBe("refused");
		expect(processOf(0).written).toHaveLength(1);
	});
});

describe("restart", () => {
	async function restarted(): Promise<{ route: TeamLeadRoute; childId: string; sessionFile: string; stops: { childId: string; leafId: string }[] }> {
		const { route, stops } = await makeRoute();
		const { childId, sessionFile } = await route.start("Fix the reader");
		await route.restart(childId);
		return { route, childId, sessionFile, stops };
	}

	it("ends the first Pi process and starts a second one on the same session file", async () => {
		const { sessionFile } = await restarted();
		expect(processOf(0).closed || processOf(0).stdinClosed).toBe(true);
		expect(opened.calls).toHaveLength(2);
		const argv = opened.calls[1]?.options.argv ?? [];
		const at = argv.indexOf("--mode");
		expect(argv.slice(at, at + 4)).toEqual(["--mode", "rpc", "--session", sessionFile]);
	});

	it("does not send the task again", async () => {
		await restarted();
		expect(linesWritten(processOf(1)).filter((line) => line.type === "prompt")).toHaveLength(0);
	});

	it("calls the stop handler for the stop of the new process, with the same child id", async () => {
		const { childId, stops } = await restarted();
		processOf(1).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(1));
		await settle(100);
		expect(stops).toEqual([{ childId, leafId: "leaf-1" }]);
	});

	it("sends a later steer to the new process", async () => {
		const { route, childId } = await restarted();
		const sent = route.steer(childId, "After the restart.");
		await waitUntil(async () => processOf(1).written.length, reached(1));
		processOf(1).emitStdout(STEER_QUEUED);
		expect(await answerOf(sent)).toBe("queued");
		expect(steerLines(processOf(0))).toHaveLength(0);
		expect(steerLines(processOf(1))).toEqual([{ type: "prompt", message: "After the restart.", streamingBehavior: "steer" }]);
	});
});

describe("a failed stop", () => {
	/** A route whose stop handler fails for the first stop and works for the next ones. `onError` records what it receives. */
	async function failingRoute(options: { withOnError: boolean; failLeaf?: boolean } = { withOnError: true }) {
		const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
		const { env } = fakeEnv("/work/box");
		const errors: { error: unknown; childId: string }[] = [];
		let leafCalls = 0;
		const route = createRpcTeamLeadRoute({
			env,
			sessionDir: SESSION_DIR,
			leafId: async () => {
				leafCalls += 1;
				if (options.failLeaf === true && leafCalls === 1) throw new Error("leaf read failed");
				return `leaf-${leafCalls}`;
			},
			...(options.withOnError ? { onError: (error: unknown, childId: string) => void errors.push({ error, childId }) } : {}),
		});
		const stops: { childId: string; leafId: string }[] = [];
		const failure = new Error("priority read exited with 1");
		route.onStop(async (stop) => {
			stops.push(stop);
			if (stops.length === 1 && options.failLeaf !== true) throw failure;
		});
		return { route, errors, stops, failure };
	}

	it("gives the error of the stop handler to onError, once, with the id of the team lead", async () => {
		const { route, errors, failure } = await failingRoute();
		const { childId } = await route.start("Fix the reader");
		processOf(0).emitStdout(SETTLED);
		await waitUntil(async () => errors.length, reached(1), 1500);
		await settle(100);
		expect(errors).toHaveLength(1);
		expect(errors[0]?.error).toBe(failure);
		expect(errors[0]?.childId).toBe(childId);
	});

	it("gives the error of the leaf read to onError too, because that stop is lost as well", async () => {
		const { route, errors, stops } = await failingRoute({ withOnError: true, failLeaf: true });
		const { childId } = await route.start("Fix the reader");
		processOf(0).emitStdout(SETTLED);
		await waitUntil(async () => errors.length, reached(1), 1500);
		await settle(100);
		expect(errors).toHaveLength(1);
		expect((errors[0]?.error as Error).message).toBe("leaf read failed");
		expect(errors[0]?.childId).toBe(childId);
		expect(stops).toHaveLength(0);
	});

	it("runs the next stop of the same team lead after a failed one, and reports no error for it", async () => {
		const { route, errors, stops } = await failingRoute();
		const { childId } = await route.start("Fix the reader");
		processOf(0).emitStdout(SETTLED);
		await waitUntil(async () => errors.length, reached(1), 1500);
		processOf(0).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(2), 1500);
		await settle(100);
		expect(stops).toEqual([
			{ childId, leafId: "leaf-1" },
			{ childId, leafId: "leaf-2" },
		]);
		expect(errors).toHaveLength(1);
	});

	it("runs the stops of another team lead after a failed one", async () => {
		const { route, errors, stops } = await failingRoute();
		await route.start("Task one");
		const second = await route.start("Task two");
		processOf(0).emitStdout(SETTLED);
		await waitUntil(async () => errors.length, reached(1), 1500);
		processOf(1).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(2), 1500);
		await settle(100);
		expect(stops[1]?.childId).toBe(second.childId);
		expect(errors).toHaveLength(1);
	});

	it("keeps a stop going without an onError hook: the next stop still runs", async () => {
		const { route, stops } = await failingRoute({ withOnError: false });
		await route.start("Fix the reader");
		processOf(0).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(1), 1500);
		processOf(0).emitStdout(SETTLED);
		await waitUntil(stopCount(stops), reached(2), 1500);
		expect(stops).toHaveLength(2);
	});
});
