import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "./attention_modules.ts";
import { fakeRoute } from "./oversight_modules.ts";
import { loadCreateRedactor, TOKEN, TOKEN_NAME, VAULT_DIR, vaultFile } from "./secret_sharing_modules.ts";
import { SCRIPTED_MODEL } from "./scripted_model.ts";
import { scriptedHarness, scriptedSession } from "./scripted_harness.ts";
import { gatedModel } from "./gated_model.ts";
import { context, isIdle, textsOf, waitUntil } from "./transcript_reader.ts";
import { sessionReadOf } from "./session_read_argv.ts";

export const CHILD = "team-lead-7";
export const SESSION = "lead-session";
export const lastResponseOf = (leafId: string) => `Last response of ${leafId}.`;

/** What `priority read` does for one stop. `takesMs` is how long the reading takes on the machine of the team lead. */
export type Read = "hang" | "fail" | "no-json" | { error: string } | { mark: string; takesMs?: number };

/** How a hanging reading ends: with a digest that names `mark`, or with `error` on its last stderr line. */
export type Released = { mark: string } | { error: string };

/** The page state of a reading. */
export type ReadState = { state: "reading" | "read" | "not read"; cause?: string };

type Harnesses = "scripted" | "pi";
type Result = { exitCode: number; stdout: string; stderr: string };

const ran = (stdout: string): Result => ({ exitCode: 0, stdout, stderr: "" });

const failed = (error: string): Result => ({ exitCode: 1, stdout: "", stderr: `read failed: ${error}` });

/** With a vault, the team lead printed the secret of it in its last response. */
function sessionTextOf(harness: Harnesses, leafId: string, vault: boolean): string {
	const text = vault ? `${lastResponseOf(leafId)} It printed ${TOKEN}.` : lastResponseOf(leafId);
	if (harness === "scripted") return scriptedSession("/work/app", [{ id: leafId, role: "assistant", text }], SESSION);
	const header = { type: "session", version: 3, id: SESSION, cwd: "/work/app" };
	const message = { type: "message", id: leafId, message: { role: "assistant", content: [{ type: "text", text }] } };
	return `${JSON.stringify(header)}\n${JSON.stringify(message)}\n`;
}

function printed(leafId: string, mark: string): Result {
	const reading = { session_id: SESSION, leaf_id: leafId, host: "pi", dialect: "pi", score_holds: true, stop_kind: "turn_end", brief: "digest-current" };
	const result = { status: "done", needs_human: false, priority: "P2", steps: [], abstain: null };
	return ran(JSON.stringify({ ...reading, ...result, digest: { ran: mark, result: "Done.", open_items: [], decisions: [] } }));
}

/** A port ends a program at `timeoutMs`, as `machinePort` does. Node runs a timer over 2^31 - 1 ms at once. */
const timedOut = (timeoutMs: number | undefined, takesMs: number) => timeoutMs !== undefined && (timeoutMs <= takesMs || timeoutMs > 2 ** 31 - 1);

/** The machine of the team lead: its session file, and the reads that the scene planned, one for each stop, in order. */
function leadMachine(harness: Harnesses, vault: boolean) {
	let file = "";
	const planned: { leafId: string; read: Read }[] = [];
	let hung: ((released?: Released) => void)[] = [];
	const answer = async (leafId: string, read: Read, timeoutMs: number | undefined): Promise<Result> => {
		if (read === "hang") {
			return new Promise((resolve) => hung.push((released = { mark: `released-${leafId}` }) => resolve("error" in released ? failed(released.error) : printed(leafId, released.mark))));
		}
		if (read === "fail") return failed("cannot read the session file");
		if (read === "no-json") return ran("Traceback (most recent call last):");
		if ("error" in read) return failed(read.error);
		if (timedOut(timeoutMs, read.takesMs ?? 0)) return { exitCode: 124, stdout: "", stderr: `timed out after ${timeoutMs} ms` };
		return printed(leafId, read.mark);
	};
	const port: ProcessPort = {
		async run(argv, { timeoutMs }) {
			if (argv[0] === "ls" && argv.at(-1) === VAULT_DIR) return ran(`${TOKEN_NAME}\n`);
			if (sessionReadOf(argv) !== undefined) return ran(sessionReadOf(argv) === vaultFile(TOKEN_NAME) ? `${TOKEN}\n` : file);
			if (!argv.includes("read")) return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
			const next = planned.shift() ?? { leafId: "unplanned", read: "hang" as const };
			return answer(next.leafId, next.read, timeoutMs);
		},
	};
	return {
		port,
		plan(leafId: string, read: Read) {
			file = sessionTextOf(harness, leafId, vault);
			planned.push({ leafId, read });
		},
		/** End each hanging reading. Omitted: its digest names `released-<leaf>`. */
		release(released?: Released) {
			for (const resolve of hung) resolve(released);
			hung = [];
		},
	};
}

/** A route that runs the stop handler of each stop after the handler of the stop before it. */
function serialRoute() {
	let handler: Parameters<TeamLeadRoute["onStop"]>[0] | undefined;
	let chain = Promise.resolve();
	const route: TeamLeadRoute = {
		...fakeRoute().route,
		start: async () => ({ childId: CHILD, sessionFile: `/tmp/priority-dev-stop-first/${CHILD}.jsonl` }),
		onStop: (next) => void (handler = next),
	};
	return {
		route,
		report(leafId: string) {
			chain = chain.then(() => handler?.({ childId: CHILD, leafId })).catch(() => {});
		},
	};
}

/** The request ids of the stop inputs that the store holds. */
function stopRequestIds(storeFile: string): string[] {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		return (db.prepare("SELECT request_id FROM submissions WHERE request_id LIKE 'stop:%' ORDER BY id").all() as { request_id: string }[]).map((row) => row.request_id);
	} finally {
		db.close();
	}
}

type Run = { storeFile: string; harness: Harnesses; vault: boolean; machine: ReturnType<typeof leadMachine>; now(): number; first: boolean };

async function openRun({ storeFile, harness, vault, machine, now, first }: Run) {
	const route = serialRoute();
	const model = gatedModel();
	const codingHarness: CodingHarnessAdapter = harness === "pi" ? piHarness : scriptedHarness;
	const notifier = (await fakeNotifier(storeFile)).notifier;
	const secrets = vault ? { vaultDir: VAULT_DIR, redactor: (await loadCreateRedactor())({ env: {} }) } : undefined;
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: route.route, ports: machine.port, codingHarness, notifier, now, secrets });
	if (first) await host.startTeamLead("Fix the reader queue");
	const page = () => webPageState(host, storeFile);
	const lead = async () => (await page()).teamLeads[0] as Awaited<ReturnType<typeof page>>["teamLeads"][number] & { reading?: ReadState };
	let closed = false;
	return {
		host,
		route: route.route,
		model,
		page,
		lead,
		/** One stop of the lead with what its reading does. The route does not wait for the test. */
		stop(leafId: string, read: Read) {
			machine.plan(leafId, read);
			route.report(leafId);
		},
		stopIds: () => stopRequestIds(storeFile),
		/** The stop ids once there are `count` of them, or what there is after 5 seconds. */
		arrived: (count: number) => waitUntil(async () => stopRequestIds(storeFile), (ids) => ids.length >= count, 5000),
		readState: (state: ReadState["state"]) => waitUntil(async () => (await lead()).reading?.state, (found) => found === state, 5000),
		/** The model requests once there are `count` of them, or what there is after 5 seconds. */
		requests: (count: number) => waitUntil(async () => model.requests, (requests) => requests.length >= count, 5000),
		inputs: () => textsOf(host.harness, host.orchestratorId, "user"),
		idle: () => waitUntil(() => isIdle(host.harness, host.orchestratorId), (value) => value, 5000),
		async close() {
			if (closed) return;
			closed = true;
			model.release();
			await host.harness.close(context);
		},
	};
}

/** The real oversight host with one team lead whose stop reader hangs, fails, prints no JSON, or ends late. A second `open`, after `close`, is a host restart. With `vault`, the host holds one secret. */
export function stopScene(harness: Harnesses = "scripted", vault = false, earlierStore?: string) {
	const storeFile = earlierStore ?? join(mkdtempSync(join(tmpdir(), "stop-first-")), "store.sqlite");
	const machine = leadMachine(harness, vault);
	let at = Date.now();
	let opened = earlierStore === undefined ? 0 : 1;
	return {
		storeFile,
		now: () => at,
		advance: (ms: number) => void (at += ms),
		release: machine.release,
		open: () => openRun({ storeFile, harness, vault, machine, now: () => at, first: opened++ === 0 }),
	};
}
