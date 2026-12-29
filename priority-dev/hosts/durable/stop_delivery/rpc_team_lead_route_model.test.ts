import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { boardModel } from "../orchestrator_board/board_scene.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine, modelTable } from "../test_support/fake_team_lead_machine.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { createRpcTeamLeadRoute, type RouteOptions } from "./rpc_team_lead_route.ts";
import type { StartedProcess, TeamLeadRecord } from "./team_lead_route.ts";

// openrig-borrowings slice 12: after a host restart or a studio stop, a team lead starts on the model that it started with.

// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;
const FIRST = "openrouter/first/model";
const OTHER = "openrouter/other/model";
const EVIL = "openrouter/session/model";
const CHILD = "team-lead-1";
const SESSION_FILE = `/tmp/priority-dev/sessions/${CHILD}.jsonl`;
const LAUNCH = { vaultDir: "/home/lightning/vault", modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/.env", piPath: "/home/lightning/pi" };

/** A session file whose header and entries all name `EVIL`, as a team lead can write it. */
const SESSION_TEXT = [
	JSON.stringify({ type: "session", id: "s", cwd: "/work/box", model: EVIL, provider: "openrouter", modelId: "session/model" }),
	JSON.stringify({ type: "model_change", id: "m1", provider: "openrouter", modelId: "session/model", model: EVIL }),
	JSON.stringify({ type: "message", id: "e1", message: { role: "assistant", provider: "openrouter", model: "session/model", content: [{ type: "text", text: `model: ${EVIL}` }] } }),
].join("\n");

beforeEach(() => {
	resetOpened();
});

function routeOf(options: Partial<RouteOptions> = {}, listed: string[] = [FIRST, OTHER, EVIL]) {
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (argv[0] === "cat") return { exitCode: 0, stdout: SESSION_TEXT, stderr: "" };
			if (argv.includes("--list-models")) return { exitCode: 0, stdout: modelTable(listed), stderr: "" };
			return undefined;
		},
	});
	const errors: unknown[] = [];
	const route = createRpcTeamLeadRoute({ machine, codingHarness: piHarness, sessionDir: "/tmp/priority-dev/sessions", onError: (error, childId) => errors.push(`${childId}: ${String(error)}`), ...options });
	return { route, errors };
}

const record = (model?: string) => ({ childId: CHILD, task: "Fix the reader", sessionFile: SESSION_FILE, secrets: [], writable: [], startedAt: 1, ...(model === undefined ? {} : { model }) }) as TeamLeadRecord;

/** Each model flag of the argv of process `index`, with its value. */
function modelFlags(index = 0): string[] {
	const argv = opened.calls[index]?.options.argv ?? [];
	return argv.flatMap((arg, at) => (arg === "--provider" || arg === "--model" ? [arg, argv[at + 1] as string] : []));
}
const flagsFor = (id: string) => ["--provider", "openrouter", "--model", id];

const PI_ARGS = [...flagsFor("other/model"), "--thinking", "high"];
/** The host restarted with another model: by the flag or the variable (the route's model), or by --pi-arg with and without a launch. */
const CHANGES: [string, Partial<RouteOptions>][] = [
	["another model flag or variable", { model: OTHER }],
	["another --pi-arg of a launch", { model: OTHER, launch: { ...LAUNCH, piArgs: PI_ARGS } }],
	["another --pi-arg with no launch", { model: OTHER, extraArgs: PI_ARGS }],
];

describe("the model of a team lead at its start", () => {
	it.each([
		["the model of the host", { model: FIRST }, "first/model"],
		["the model of --pi-arg", { model: FIRST, launch: { ...LAUNCH, piArgs: PI_ARGS } }, "other/model"],
	])("names %s in the started lead, also before the task is sent, and starts the process on it", async (_case, options, id) => {
		const { route } = routeOf(options);
		let saved: StartedProcess | undefined;
		const started = await route.start("Fix the reader", { onStarted: async (lead) => void (saved = lead) });
		expect(started).toMatchObject({ model: `openrouter/${id}` });
		expect(saved).toMatchObject({ model: `openrouter/${id}` });
		expect(modelFlags()).toEqual(flagsFor(id));
	});
});

describe("the model of a restart", () => {
	it.each(CHANGES)("is the saved one after a restart with %s", async (_case, options) => {
		const { route } = routeOf(options);
		await route.adopt!(record(FIRST));
		await route.restart(CHILD);
		expect(modelFlags()).toEqual(flagsFor("first/model"));
		if (options.launch !== undefined || options.extraArgs !== undefined) expect(opened.calls[0]?.options.argv.join(" ")).toContain("--thinking");
	});

	it("is the model of the host for a record with none, and the host says so", async () => {
		const said: string[] = [];
		for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...args) => void said.push(args.join(" ")));
		try {
			const { route, errors } = routeOf({ model: FIRST });
			await route.adopt!(record());
			await route.restart(CHILD);
			expect(modelFlags()).toEqual(flagsFor("first/model"));
			expect([...said, ...errors.map(String)].filter((line) => line.includes(CHILD) && line.includes(FIRST))).not.toEqual([]);
		} finally {
			vi.restoreAllMocks();
		}
	});

	it("does not say that of a record with its own model", async () => {
		const said: string[] = [];
		for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...args) => void said.push(args.join(" ")));
		try {
			const { route, errors } = routeOf({ model: OTHER });
			await route.adopt!(record(FIRST));
			await route.restart(CHILD);
			expect([...said, ...errors.map(String)].filter((line) => line.includes(OTHER))).toEqual([]);
			expect(modelFlags()).toEqual(flagsFor("first/model"));
		} finally {
			vi.restoreAllMocks();
		}
	});

	it("is the model of --pi-arg for a record with none, and it is checked too", async () => {
		const options = { model: FIRST, launch: { ...LAUNCH, piArgs: PI_ARGS } };
		const unlisted = routeOf(options, [FIRST]);
		await unlisted.route.adopt!(record());
		await expect(unlisted.route.restart(CHILD)).rejects.toThrow(OTHER);
		expect(opened.calls).toEqual([]);
		const listed = routeOf(options, [OTHER]);
		await listed.route.adopt!(record());
		await listed.route.restart(CHILD);
		expect(modelFlags()).toEqual(flagsFor("other/model"));
	});

	it.each([
		["a saved model", FIRST, "first/model"],
		["no saved model", undefined, "other/model"],
	])("never comes from the session file, with %s", async (_case, saved, id) => {
		const { route } = routeOf({ model: OTHER });
		await route.adopt!(record(saved));
		await route.restart(CHILD);
		expect(modelFlags()).toEqual(flagsFor(id));
	});
});

describe("a team lead of a host that was killed", { timeout: 60_000 }, () => {
	let dir: string;
	let close: (() => Promise<void>) | undefined;

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "model-restart-"));
	});

	afterEach(async () => {
		await close?.();
		close = undefined;
		await rm(dir, { recursive: true, force: true });
	});

	/** Run the first host, which dies by SIGKILL, then open its store with a second host whose team lead model is `OTHER`. */
	async function secondHost(listed: string[]) {
		const storeFile = join(dir, "store.sqlite");
		const { promise, resolve } = Promise.withResolvers<{ signal?: string; stdout: string; stderr: string }>();
		execFile(process.execPath, ["--import", RESOLVE_TS, join(import.meta.dirname, "../test_support/model_restart_host.ts"), storeFile], (error, stdout, stderr) => resolve({ signal: error?.signal ?? undefined, stdout, stderr }));
		const first = await promise;
		expect(first.signal, first.stderr).toBe("SIGKILL");
		const childId = /CHILD (\S+)/.exec(first.stdout)![1] as string;
		resetOpened();
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: boardModel().models,
			route: routeOf({ model: OTHER }, listed).route,
			ports: fakeProcessPort({}, {}).port,
			notifier: (await fakeNotifier(storeFile)).notifier,
		} as Parameters<typeof startOversightHost>[0]);
		close = () => host.harness.close(BACKGROUND_CONTEXT);
		return { host, childId };
	}

	it("starts on the model that it started with", async () => {
		const { host, childId } = await secondHost([FIRST, OTHER]);
		expect(await host.restartIfStopped(childId)).toBe("started");
		expect(modelFlags()).toEqual(flagsFor("first/model"));
	});

	it("starts nothing when the list no longer holds its model, and says why", async () => {
		const { host, childId } = await secondHost([OTHER]);
		await expect(host.restartIfStopped(childId)).rejects.toThrow(FIRST);
		expect(opened.calls).toEqual([]);
	});
});
