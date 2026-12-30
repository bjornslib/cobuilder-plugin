import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { ConversationEntry } from "../conversation_view/conversation_entries.ts";
import type { RunView } from "../scenario_run/scenario_checks.ts";
import type { RunPorts } from "../scenario_run/scenario_ports.ts";
import type { Check, CheckResult, Scenario, ScenarioResult } from "../scenario_run/scenario_types.ts";
import { exportOf } from "./host_modules.ts";
import type { TelegramHost } from "./telegram_scenario_modules.ts";

/**
 * The pinned contract of scenario_run/ (slice 30, E11, "A scenario runs by itself"). Each loader gives the function of its module, or fails an assertion
 * while the module does not export it, so a missing module is a failing test and not an import error.
 *
 * scenario_types.ts: `parseScenario(value)` gives the Scenario, or throws an Error that names the bad field.
 * scenario_checks.ts: `runChecks(checks, view, ports)` gives one { check, ok, detail } for each check, in order. The view is a RunView.
 * scenario_run.ts: `runScenario(s, { jobsRoot, port, ports })` gives a ScenarioResult. It starts the host through `ports.startHost`, posts the goal to the
 *   gateway URL that the host gives, polls the gateway, and runs the checks once the run is done or stopped.
 * scenario_report.ts: `writeReport(result, dir)` writes `<dir>/<name>.json` and `<dir>/<name>.md`, and gives their paths.
 */
export type ParseScenario = (value: unknown) => Scenario;
export type RunChecks = (checks: Check[], view: RunView, ports: RunPorts) => Promise<CheckResult[]>;
export type RunScenario = (s: Scenario, o: { jobsRoot: string; port: number; ports: RunPorts }) => Promise<ScenarioResult>;
export type WriteReport = (result: ScenarioResult, dir: string) => Promise<{ json: string; markdown: string }>;

export const loadParseScenario = () => exportOf<ParseScenario>("../scenario_run/scenario_types.ts", "parseScenario");
export const loadRunChecks = () => exportOf<RunChecks>("../scenario_run/scenario_checks.ts", "runChecks");
export const loadRunScenario = () => exportOf<RunScenario>("../scenario_run/scenario_run.ts", "runScenario");
export const loadWriteReport = () => exportOf<WriteReport>("../scenario_run/scenario_report.ts", "writeReport");

/** One conversation entry, numbered `n` and timed at `n`. */
export function entryAt(n: number, kind: string, text: string, extra: Partial<ConversationEntry> = {}): ConversationEntry {
	return { n, kind, text, time: n, ...extra };
}

/** A RunView with no conversations, an empty state, and no job folders, unless the test gives them. */
export const runView = (o: Partial<RunView> = {}): RunView => ({ conversations: [], state: { attention: [] }, jobDirs: [], ...o });

export const FAKE_TOKEN = "scenario-token-4f2a9c";

export type FakeConversation = { id: string; kind: "orchestrator" | "team-lead"; title: string; entries: ConversationEntry[] };
/** One post of a board thread, as `GET /api/board/thread/<id>` shows it. */
export type FakePost = { author: { address: string; kind: "orchestrator" | "team-lead"; name: string }; text: string };
export type FakeThread = { id: string; channel: string; posts: FakePost[] };
/** The live state that the fake gateway serves. A test changes it on the scripted clock. */
/** What `GET /api/state` says of one team lead that the runner reads. */
export type FakeTeamLead = { id: string; lastStopAt: number | null; turnRunning: boolean };
export type FakeRun = { conversations: FakeConversation[]; attention: object[]; teamLeads?: FakeTeamLead[]; threads?: FakeThread[]; keepsPressedItems?: boolean };
/** The body of one `POST /api/item`. */
export type Pressed = { actionHash: string; decision: string };
export type Posted = { auth: string | undefined; body: { text: string; requestId: string } };
export type FakeGateway = { url: string; posted: Posted[]; pressed: Pressed[]; close(): Promise<void> };

async function readBody(req: IncomingMessage): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	return Buffer.concat(chunks).toString();
}

function routeBoard(threads: FakeThread[], path: string, send: (status: number, value: unknown) => void): void {
	if (path === "/api/board") {
		return send(200, { threads: threads.map(({ id, channel, posts }) => ({ id, channel, author: posts[0]!.author, replies: posts.length - 1 })) });
	}
	const thread = threads.find((one) => path === `/api/board/thread/${one.id}`);
	return thread === undefined ? send(404, { error: "not found" }) : send(200, thread);
}

function routeFake(run: FakeRun, posted: Posted[], pressed: Pressed[], req: IncomingMessage, res: ServerResponse, body: string): void {
	const send = (status: number, value: unknown) => {
		res.writeHead(status, { "content-type": "application/json" });
		res.end(JSON.stringify(value));
	};
	const auth = req.headers.authorization;
	if (auth !== `Bearer ${FAKE_TOKEN}`) return send(401, { error: "The host refused this page." });
	const path = new URL(req.url ?? "/", "http://fake").pathname;
	if (req.method === "POST" && path === "/api/answer") {
		posted.push({ auth, body: JSON.parse(body) as Posted["body"] });
		return send(200, { ok: true });
	}
	if (req.method === "POST" && path === "/api/item") {
		const press = JSON.parse(body) as Pressed;
		pressed.push(press);
		if (!run.keepsPressedItems) run.attention = run.attention.filter((item) => !("actionHash" in item) || item.actionHash !== press.actionHash);
		return send(200, { outcome: run.keepsPressedItems ? "error" : "sent" });
	}
	if (req.method !== "GET") return send(405, { error: "method not allowed" });
	if (path === "/api/state") return send(200, { messages: [], teamLeads: run.teamLeads ?? [], attention: run.attention });
	if (path === "/api/conversations") {
		return send(200, run.conversations.map(({ entries, ...summary }) => ({ ...summary, entries: entries.length })));
	}
	if (path === "/api/board" || path.startsWith("/api/board/thread/")) return routeBoard(run.threads ?? [], path, send);
	const found = run.conversations.find((conversation) => path === `/api/conversation/${conversation.id}`);
	if (found === undefined) return send(404, { error: "not found" });
	return send(200, { entries: found.entries });
}

/**
 * A fake gateway on loopback: the routes of web_gateway.ts that the runner reads (`/api/state`, `/api/conversations`, `/api/conversation/<id>`,
 * `/api/board`, `/api/board/thread/<id>`) `POST /api/answer`, and `POST /api/item`, which drops the pressed item unless `run.keepsPressedItems`. Every call needs `Authorization: Bearer FAKE_TOKEN`. `posted` lists each answer that the gateway took.
 */
export async function fakeGateway(run: FakeRun): Promise<FakeGateway> {
	const posted: Posted[] = [];
	const pressed: Pressed[] = [];
	const server = createServer((req, res) => {
		readBody(req).then((body) => routeFake(run, posted, pressed, req, res, body));
	});
	const listening = Promise.withResolvers<void>();
	server.once("error", listening.reject);
	server.listen(0, "127.0.0.1", listening.resolve);
	await listening.promise;
	const { port } = server.address() as AddressInfo;
	return {
		url: `http://127.0.0.1:${port}/`,
		posted,
		pressed,
		close: async () => {
			const closed = Promise.withResolvers<void>();
			server.closeAllConnections();
			server.close(() => closed.resolve());
			await closed.promise;
		},
	};
}

export type ScriptedOptions = {
	url?: string;
	startError?: Error;
	jobs?: string[];
	files?: Record<string, string>;
	vault?: Record<string, string>;
	commandCode?: number;
	/** The team lead id by blocker thread id, as the store of the run records it. */
	raisers?: Record<string, string>;
	costs?: number[];
	onTick?: (at: number) => void;
};

export type Calls = {
	starts: { port: number; storeFile: string; jobsRoot: string; telegram?: TelegramHost }[];
	stops: number;
	removed: { jobsRoot: string; storeFile: string }[];
	sleeps: number[];
	jobReads: { jobDir: string; path: string; at: number }[];
	commands: { jobDir: string; command: string }[];
	vaultReads: string[];
};

export type Scripted = { ports: RunPorts; calls: Calls; clock: { at: number } };

/**
 * Ports with a scripted clock. `sleep` moves the clock on and then calls `onTick`, so a test can change the fake gateway at a given time.
 * `files` maps `<jobDir>/<path>` to the text of a file. `costs` gives each `costUsd()` reading in turn, then repeats the last one.
 * `runInJob` exits with `commandCode` (default 0). `vaultValue` reads `vault`. `calls` records every port call.
 */
export function scriptedPorts(o: ScriptedOptions = {}): Scripted {
	const calls: Calls = { starts: [], stops: 0, removed: [], sleeps: [], jobReads: [], commands: [], vaultReads: [] };
	const clock = { at: 0 };
	const costs = o.costs ?? [0];
	let reads = 0;
	const ports: RunPorts = {
		async startHost(start) {
			calls.starts.push(start);
			if (o.startError !== undefined) throw o.startError;
			return {
				url: o.url ?? "",
				token: FAKE_TOKEN,
				stop: async () => {
					calls.stops += 1;
				},
			};
		},
		async blockerRaisers() {
			return o.raisers ?? {};
		},
		async jobDirs() {
			return o.jobs ?? [];
		},
		async readJobFile(jobDir, path) {
			calls.jobReads.push({ jobDir, path, at: clock.at });
			return o.files?.[`${jobDir}/${path}`];
		},
		async runInJob(jobDir, command) {
			calls.commands.push({ jobDir, command });
			return { code: o.commandCode ?? 0 };
		},
		async vaultValue(name) {
			calls.vaultReads.push(name);
			return o.vault?.[name] ?? "";
		},
		async costUsd() {
			const value = costs[Math.min(reads, costs.length - 1)] ?? 0;
			reads += 1;
			return value;
		},
		now: () => clock.at,
		async sleep(ms) {
			calls.sleeps.push(ms);
			clock.at += ms;
			o.onTick?.(clock.at);
		},
		async removeRun(where) {
			calls.removed.push(where);
		},
	};
	return { ports, calls, clock };
}
