import { beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened, type FakeRpcProcess } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { fakeTeamLeadMachine, modelTable, readsOpenRouter } from "../test_support/fake_team_lead_machine.ts";
import { createRpcTeamLeadRoute } from "../stop_delivery/rpc_team_lead_route.ts";
import { scriptedHarness, scriptedSession } from "../test_support/scripted_harness.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";
import type { CodingHarnessAdapter } from "./coding_harness.ts";
import { piHarness } from "./pi/pi_harness.ts";
import type { BoardArgs } from "../team_lead_board/team_lead_board_contract.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

const SESSION_DIR = "/tmp/priority-dev/sessions";
const CWD = "/work/box";
const ENTRIES = [
	{ id: "e1", role: "user", text: "Fix the reader" },
	{ id: "e2", role: "assistant", text: "done id-10" },
	{ id: "e3", role: "user", text: "From your orchestrator (steer id-9):\nsteer text" },
	{ id: "e4", role: "assistant", text: "final" },
];

type HarnessCase = {
	adapter: CodingHarnessAdapter;
	/** Model flags as extra arguments of the lead, and the output of the model list for these models. */
	modelFlags: (model: string) => string[];
	modelList: (models: string[]) => string;
	/** True when the harness has a second list for an OpenRouter model. */
	secondList: boolean;
	sessionText: (entries: typeof ENTRIES) => string;
	lines: {
		stopped: string;
		queued: string;
		refused: string;
		board: (callId: string, args: BoardArgs) => string;
		/** The answer to the stats line. An absent figure is one that the harness does not know. */
		stats: (figures: { percent?: number; window?: number; cost?: number }) => string;
	};
};

const piSessionText = (entries: typeof ENTRIES) =>
	[
		JSON.stringify({ type: "session", cwd: CWD }),
		...entries.map((e) => JSON.stringify({ type: "message", id: e.id, message: { role: e.role, content: [{ type: "text", text: e.text }] } })),
	].join("\n") + "\n";

const CASES: Record<string, HarnessCase> = {
	pi: {
		adapter: piHarness,
		modelFlags: (model) => ["--provider", model.slice(0, model.indexOf("/")), "--model", model.slice(model.indexOf("/") + 1)],
		modelList: modelTable,
		secondList: true,
		sessionText: piSessionText,
		lines: {
			stats: ({ percent, window, cost }) => {
				const contextUsage = window === undefined ? undefined : { tokens: percent === undefined ? null : 10, contextWindow: window, percent: percent ?? null };
				return `${JSON.stringify({ type: "response", command: "get_session_stats", success: true, data: { cost, contextUsage } })}\n`;
			},
			stopped: '{"type":"agent_settled","aborted":false}\n',
			queued: '{"type":"response","command":"prompt","success":true,"data":{"disposition":"queued"}}\n',
			refused: '{"type":"response","command":"prompt","success":false,"error":"prompt rejected"}\n',
			board: (callId, args) =>
				`${JSON.stringify({ type: "extension_ui_request", id: callId, method: "editor", title: "priority-board", prefill: JSON.stringify({ v: 1, args }) })}\n`,
		},
	},
	scripted: {
		adapter: scriptedHarness,
		modelFlags: (model) => ["--as", model],
		modelList: (models) => models.map((model) => `M|${model}\n`).join(""),
		secondList: false,
		sessionText: (entries) => scriptedSession(CWD, entries),
		lines: {
			stats: ({ percent, window, cost }) => `STATS ${percent ?? "-"} ${window ?? "-"} ${cost ?? "-"}\n`,
			stopped: "IDLE\n",
			queued: "STEER-OK\n",
			refused: "STEER-NO\n",
			board: (callId, args) => `ASK ${callId} ${JSON.stringify(args)}\n`,
		},
	},
};

beforeEach(() => {
	resetOpened();
});

function makeRoute(c: HarnessCase, model?: string) {
	const sessionText = c.sessionText(ENTRIES);
	const machine = fakeTeamLeadMachine(CWD, {}, fakeOpenProcess, false, {
		run: async (argv) => (sessionReadOf(argv) !== undefined ? { exitCode: 0, stdout: sessionText, stderr: "" } : undefined),
	});
	return createRpcTeamLeadRoute({ codingHarness: c.adapter, model, machine, sessionDir: SESSION_DIR, onError: () => {} });
}

const processOf = (index: number): FakeRpcProcess => {
	const call = opened.calls[index];
	if (call === undefined) throw new Error(`no process ${index} was opened`);
	return call.process;
};

const written = (index: number) => processOf(index).written.join("");

describe.each(Object.entries(CASES))("%s coding harness contract", (_name, c) => {
	const { adapter } = c;

	it("starts the program with its command args and sends the task first on stdin", async () => {
		const route = makeRoute(c);
		const { sessionFile } = await route.start("Fix the reader");
		const argv = opened.calls[0]?.options.argv ?? [];
		expect(argv[0]).toBe(adapter.program);
		expect(argv).toContain(sessionFile);
		await waitUntil(
			async () => written(0),
			(out) => out.startsWith(adapter.taskLine("Fix the reader")),
		);
	});

	it("starts the lead with the argv of its lead command for the model of the route", async () => {
		const model = "openrouter/a/b";
		const route = makeRoute(c, model);
		const { sessionFile } = await route.start("Fix the reader");
		const { args } = adapter.leadCommand({ sessionFile, agentDir: "", model, extraArgs: [], sandboxed: false, board: false });
		expect(opened.calls[0]?.options.argv).toEqual([adapter.program, ...args]);
	});

	it("gives the stop handler the child id and the newest leaf of the session", async () => {
		const route = makeRoute(c);
		const stop = Promise.withResolvers<{ childId: string; leafId: string }>();
		route.onStop(async (s) => stop.resolve(s));
		const { childId } = await route.start("Fix the reader");
		processOf(0).emitStdout(c.lines.stopped);
		expect(await stop.promise).toEqual({ childId, leafId: "e4" });
	});

	it("writes the steer line and resolves queued or refused from the answer line", async () => {
		const route = makeRoute(c);
		const { childId } = await route.start("Fix the reader");
		const queued = route.steer(childId, "change course");
		await waitUntil(
			async () => written(0),
			(out) => out.includes(adapter.steerLine("change course")),
		);
		processOf(0).emitStdout(c.lines.queued);
		expect(await queued).toBe("queued");

		const refused = route.steer(childId, "change course again");
		await waitUntil(
			async () => written(0),
			(out) => out.includes(adapter.steerLine("change course again")),
		);
		processOf(0).emitStdout(c.lines.refused);
		expect(await refused).toBe("refused");
	});

	// Openrig slice 26: the figures of a session come only from the adapter.
	it("asks for the figures with one line, and reads them from the answer, with null for each one that it does not know", () => {
		const harness = adapter as CodingHarnessAdapter & { statsLine?(): string };
		expect(typeof harness.statsLine).toBe("function");
		const request = harness.statsLine!();
		expect(request.endsWith("\n") && request.indexOf("\n") === request.length - 1).toBe(true);
		const read = (figures: Parameters<typeof c.lines.stats>[0]) => adapter.signalOf(c.lines.stats(figures).trimEnd());
		expect(read({ percent: 42, window: 200_000, cost: 0.37 })).toEqual({ kind: "stats", percent: 42, window: 200_000, cost: 0.37 });
		expect(read({ percent: 0, window: 200_000, cost: 0 })).toEqual({ kind: "stats", percent: 0, window: 200_000, cost: 0 });
		expect(read({ window: 200_000, cost: 0.5 })).toEqual({ kind: "stats", percent: null, window: 200_000, cost: 0.5 });
		expect(read({})).toEqual({ kind: "stats", percent: null, window: null, cost: null });
	});

	it("answers a board call with the result of the board, under the same call id", async () => {
		const route = makeRoute(c);
		const calls: { childId: string; dialogId: string; args: BoardArgs }[] = [];
		route.onBoard({
			callBoard: async (childId, dialogId, args) => {
				calls.push({ childId, dialogId, args });
				return { v: 1, ok: true, text: "listed" };
			},
		});
		await route.start("Fix the reader");
		processOf(0).emitStdout(c.lines.board("c1", { action: "list" }));
		const expected = adapter.boardAnswerLine("c1", { v: 1, ok: true, text: "listed" });
		await waitUntil(
			async () => written(0),
			(out) => out.includes(expected),
		);
		expect(calls).toEqual([{ childId: expect.any(String), dialogId: "c1", args: { action: "list" } }]);
	});

	it("names the model of a lead: the one of the extra arguments, else the one of the host", () => {
		expect(adapter.modelOf).toBeTypeOf("function");
		expect(adapter.modelOf("openrouter/a/b", [])).toBe("openrouter/a/b");
		expect(adapter.modelOf("openrouter/a/b", c.modelFlags("nvidia/c/d"))).toBe("nvidia/c/d");
	});

	it("starts a lead with the given model in the place of the model flags of the extra arguments", () => {
		const start = { sessionFile: "/s/lead", agentDir: "", sandboxed: false, board: false } as const;
		const { args } = adapter.leadCommand({ ...start, model: "openrouter/a/b", extraArgs: c.modelFlags("nvidia/c/d") });
		expect(args).toEqual(adapter.leadCommand({ ...start, model: "openrouter/a/b", extraArgs: [] }).args);
	});

	it("finds a model in its list only by the exact provider and id", () => {
		expect(adapter.modelListArgs).toBeTypeOf("function");
		expect(adapter.modelListed).toBeTypeOf("function");
		expect(adapter.modelListArgs().length).toBeGreaterThan(0);
		const output = c.modelList(["openrouter/a/b-1", "nvidia/c/d"]);
		expect(adapter.modelListed(output, "openrouter/a/b-1")).toBe(true);
		expect(adapter.modelListed(output, "openrouter/a/b")).toBe(false);
		expect(adapter.modelListed(output, "openrouter/c/d")).toBe(false);
	});

	it("names a second list only for an OpenRouter model, and only if it has one", () => {
		expect(adapter.providerListCommand).toBeTypeOf("function");
		expect(adapter.providerListCommand("openrouter/a/b") !== undefined && readsOpenRouter(adapter.providerListCommand("openrouter/a/b")!)).toBe(c.secondList);
		expect(adapter.providerListCommand("nvidia/a/b")).toBeUndefined();
		expect(adapter.providerListCommand("ollama/openrouter/a")).toBeUndefined();
	});

	it("restarts on the same session file and writes no task line", async () => {
		const route = makeRoute(c);
		const { childId, sessionFile } = await route.start("Fix the reader");
		await route.restart(childId);
		expect(opened.calls).toHaveLength(2);
		expect(opened.calls[1]?.options.argv).toContain(sessionFile);
		expect(written(1)).not.toContain(adapter.taskLine("Fix the reader"));
	});

	it("reads the last response, the newest leaf and the steer from a session", () => {
		const text = c.sessionText(ENTRIES);
		expect(adapter.session.lastResponse(text)).toBe("final");
		expect(adapter.session.newestLeafId(text)).toBe("e4");
		expect(adapter.session.holdsSteer(text, "id-9")).toBe(true);
		expect(adapter.session.holdsSteer(text, "id-10"), "only a user message counts").toBe(false);
	});

	// Openrig slice 25: the own session of a team lead. `lines` counts the complete lines, and `fromLine` skips that many.
	it("gives the own entries of a session from a line number, and leaves a line with no end", () => {
		const session = adapter.session as unknown as { entries?(text: string, fromLine: number): { entries: { kind: string; text: string }[]; lines: number } };
		expect(typeof session.entries).toBe("function");
		const text = c.sessionText(ENTRIES);
		const all = session.entries!(text, 0);
		expect(all.entries.map((e) => [e.kind, e.text])).toEqual(ENTRIES.map((e) => [e.role === "user" ? "input" : "assistant", e.text]));
		expect(all.lines).toBe(ENTRIES.length + 1);
		const next = session.entries!(`${text}${c.sessionText(ENTRIES).split("\n")[1]}`, 3);
		expect(next.entries.map((e) => e.text)).toEqual(ENTRIES.slice(2).map((e) => e.text));
		expect(next.lines).toBe(all.lines);
	});

	// Openrig slice 14: what a later host missed since the leaf that it saved.
	it("tells the same leaf, a settled answer after it, and a cut-off run after it apart", () => {
		const resume = (entries: typeof ENTRIES, saved: string) => adapter.session.resumeStateOf(c.sessionText(entries), saved);
		expect(resume(ENTRIES, "e4").state).toBe("same");
		expect(resume(ENTRIES, "e2")).toEqual({ state: "settled", messageId: "e4" });
		expect(resume(ENTRIES.slice(0, 3), "e2")).toEqual({ state: "cut off", messageId: "e3" });
	});

	// Openrig slice 9: the team lead writes its session file, so no folder is read from it. The route names the job folder.
	it("reads no work folder from a session", () => {
		expect(adapter.session).not.toHaveProperty("workFolder");
	});
});
