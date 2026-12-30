import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { ConversationId } from "@earendil-works/pi-durable";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { fakeOpenProcess, opened, resetOpened, type FakeRpcProcess } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { submitText } from "../orchestrator_board/board_scene.ts";
import type { BridgeResult } from "../team_lead_board/team_lead_board_contract.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { SESSION_TEXT } from "../test_support/pi_session_file.ts";
import { TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, OTHER_NAME, TOKEN_NAME, VAULT_DIR, VAULT_FILES } from "../test_support/secret_sharing_modules.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context } from "../test_support/transcript_reader.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

// Slice 13 of priority-dev-board: the orchestrator starts a stopped team lead again. Real Durable, real Board, and the real RPC route.
// Only the team lead machine's `open` and commands, and the commands of the second machine, are fakes. A host restart is a new host and a new route on the same store.

beforeEach(() => resetOpened());

const TIMEOUT = 90_000;
const RESTART = "RESTART ";
const TOOL = "restart_team_lead";
const JOBS = "/studio/jobs";
const REPOS = "/studio/repos";
const TASK = `Fix the build in repo:acme/app with secret:${TOKEN_NAME}`;
const SANDBOX = { readOnly: ["/home/lightning/.nvm"], nvmDir: "/home/lightning/.nvm", agentTemplateDir: "/home/lightning/team-lead-agent" };
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/.env", piPath: "/home/lightning/pi", piArgs: ["--model", "some/model"], sandbox: SANDBOX };

const storeFile = () => join(mkdtempSync(join(tmpdir(), "registry-")), "store.sqlite");

/** An orchestrator that calls `restart_team_lead` for each input "RESTART <childId>". */
function restartModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const offered = new Set<string>();
	const router: FauxResponseFactory = async ({ messages }) => {
		for (const message of messages) if (message.role === "system") for (const tool of message.toolsAdded ?? []) offered.add(tool.name);
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user" && text.startsWith(RESTART)) return fauxAssistantMessage(fauxToolCall(TOOL, { childId: text.slice(RESTART.length) }), { stopReason: "toolUse" });
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 100 }, () => router));
	return { models, offered };
}

/** The second machine: the vault, `priority read`, and `cat` of the session files that a test puts into `files`. */
function machine(files: Record<string, string>): ProcessPort {
	return fakeProcessPort(files).port;
}

/** One host run on `store`. `jobs` gives each team lead its own folders, a sandbox, and repo mirrors. */
async function startRun(store: string, o: { jobs?: boolean } = {}) {
	const files: Record<string, string> = { ...VAULT_FILES };
	const ports = machine(files);
	const git: string[][] = [];
	const leadMachine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (sessionReadOf(argv) !== undefined || argv[0] === "test" || argv.includes("--list-models") || argv.includes("kill-marked")) return undefined;
			git.push(argv);
			return { exitCode: 0, stdout: argv.includes("symbolic-ref") ? "main\n" : "", stderr: "" };
		},
	});
	const create = await loadCreateRpcTeamLeadRoute();
	const errors: unknown[] = [];
	const route = create({
		machine: leadMachine,
		sessionDir: "/tmp/priority-dev",
		onError: (error: unknown) => errors.push(error),
		...(o.jobs === true ? { jobsRoot: JOBS, launch: LAUNCH, repos: { reposRoot: REPOS } } : {}),
	});
	const model = restartModel();
	const startOversightHost = await loadStartOversightHost();
	const redactor = (await loadCreateRedactor())({ env: {} });
	const host = await startOversightHost({
		storeFile: store,
		model: SCRIPTED_MODEL,
		models: model.models,
		route,
		ports,
		notifier: (await fakeNotifier(store)).notifier,
		now: () => 111,
		secrets: { vaultDir: VAULT_DIR, redactor },
	} as Parameters<typeof startOversightHost>[0]);
	let closed = false;
	const close = async () => {
		if (!closed) await host.harness.close(context);
		closed = true;
	};
	onTestFinished(close);

	/** The orchestrator's own call of `restart_team_lead`, and the tool result of it. */
	const restart = async (childId: string) => {
		const view = await submitText(host.harness, host.orchestratorId, RESTART + childId);
		expect([...model.offered], `the orchestrator must be offered ${TOOL}`).toContain(TOOL);
		const result = view.messages.filter((message) => message.role === "toolResult" && message.toolName === TOOL).at(-1);
		if (result?.role !== "toolResult") throw new Error("The call has no restart result");
		return { isError: result.isError === true, text: messageText(result) };
	};
	// `teamLeads` and `steering` are on the real host, not in the pinned test type.
	const full = host as typeof host & { teamLeads(): { childId: string; task: string; startedAt: number; newest?: unknown }[]; steering: { state(): { teamLeads: string[] } } };
	return { host: full, files, git, errors, restart, close, store };
}

type Run = Awaited<ReturnType<typeof startRun>>;

/** One board dialog of a team lead process, and the response that the host writes to its stdin. */
async function dialog(process: FakeRpcProcess, id: string, args: object): Promise<BridgeResult> {
	process.emitStdout(`${JSON.stringify({ type: "extension_ui_request", id, method: "editor", title: "priority-board", prefill: JSON.stringify({ v: 1, args }) })}\n`);
	const line = await vi.waitFor(() => {
		const found = process.written.join("").split("\n").filter(Boolean).map((text) => JSON.parse(text) as { id?: string; value?: string }).find((row) => row.id === id);
		expect(found, `the response of dialog ${id}`).toBeDefined();
		return found!;
	}, 10_000);
	return JSON.parse(line.value!) as BridgeResult;
}

async function savedPosts(run: Run) {
	const storage = await openNodeSqliteStorage(run.store);
	const threads = await readSavedThreads(storage, Number(run.host.orchestratorId) as ConversationId, context);
	await storage.close(context);
	return threads.flatMap((thread) => thread.posts.map((post) => ({ threadId: thread.threadId, author: post.author, text: post.text })));
}

/** A first host run that starts one team lead with a repo, a secret of the task, and a secret of the engineer input, and ends. */
async function firstRun(store: string) {
	const run = await startRun(store, { jobs: true });
	const { childId, sessionFile } = await run.host.startTeamLead(TASK, [OTHER_NAME]);
	const pi = opened.calls[0]!.process;
	expect(await dialog(pi, "seed", { action: "post", new_channel_name: "findings", text: "before" })).toMatchObject({ ok: true });
	const before = (await savedPosts(run)).find((post) => post.text === "before")!;
	const { cwd, argv } = opened.calls[0]!.options;
	await run.close();
	resetOpened();
	return { childId, sessionFile, cwd, argv: [...argv], before };
}

describe("a team lead after a host restart", () => {
	it("is known to the steer gate and the web page at start, with no process started", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const { childId } = await firstRun(store);
		const run = await startRun(store, { jobs: true });
		expect(run.host.steering.state().teamLeads).toEqual([childId]);
		// Openrig slice 26: a lead also carries what its route says of it, so the other members are free.
		expect(run.host.teamLeads()).toEqual([expect.objectContaining({ childId, task: TASK, startedAt: 111 })]);
		expect(opened.calls).toHaveLength(0);
	});

	it("starts again by restart_team_lead with the same session file, folders, secrets, and argv, and gets no task", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const first = await firstRun(store);
		const run = await startRun(store, { jobs: true });
		const result = await run.restart(first.childId);
		expect(result.isError, result.text).toBe(false);
		expect(opened.calls).toHaveLength(1);
		const { cwd, argv } = opened.calls[0]!.options;
		expect(cwd).toBe(first.cwd);
		expect([...argv], "the argv holds the session file and each secret name").toEqual(first.argv);
		expect(opened.calls[0]!.process.written, "no task").toEqual([]);
		expect(run.git, "the job's clone exists, so no git command runs").toEqual([]);
	});

	it("keeps its seat: its next board call posts as the same author", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const first = await firstRun(store);
		const run = await startRun(store, { jobs: true });
		await run.restart(first.childId);
		expect(opened.calls).toHaveLength(1);
		const pi = opened.calls[0]!.process;
		expect(await dialog(pi, "after", { action: "reply", thread_id: first.before.threadId, text: "after" })).toMatchObject({ ok: true });
		expect((await savedPosts(run)).find((post) => post.text === "after")?.author).toEqual(first.before.author);
	});

	it("has its stops read again", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const first = await firstRun(store);
		const run = await startRun(store, { jobs: true });
		run.files[first.sessionFile] = SESSION_TEXT;
		await run.restart(first.childId);
		expect(opened.calls).toHaveLength(1);
		opened.calls[0]!.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
		await vi.waitFor(() => expect(run.host.teamLeads()[0]?.newest, String(run.errors)).toBeDefined(), 10_000);
	});

	it("is not started a second time while it runs", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const first = await firstRun(store);
		const run = await startRun(store, { jobs: true });
		await run.restart(first.childId);
		const again = await run.restart(first.childId);
		expect(again.isError, again.text).toBe(false);
		expect(opened.calls).toHaveLength(1);
		expect(opened.calls[0]!.process.closed || opened.calls[0]!.process.stdinClosed).toBe(false);
	});
});

describe("restart_team_lead in one host run", () => {
	it("leaves a running lead as it is, and starts a lead whose process ended", { timeout: TIMEOUT }, async () => {
		const run = await startRun(storeFile());
		const { childId, sessionFile } = await run.host.startTeamLead("Fix the reader");
		const running = await run.restart(childId);
		expect(running.isError, running.text).toBe(false);
		expect(opened.calls).toHaveLength(1);
		const pi = opened.calls[0]!.process;
		expect(pi.closed || pi.stdinClosed).toBe(false);

		pi.exit(1);
		await pi.exited;
		await run.restart(childId);
		expect(opened.calls.map((call) => call.options.argv.at(-1))).toEqual([sessionFile, sessionFile]);
		expect(opened.calls[1]!.process.written).toEqual([]);
	});

	it("fails for an unknown id, and starts nothing", { timeout: TIMEOUT }, async () => {
		const run = await startRun(storeFile());
		const result = await run.restart("team-lead-nobody");
		expect(result.isError).toBe(true);
		expect(result.text).toContain("team-lead-nobody");
		expect(opened.calls).toHaveLength(0);
	});
});

const SCRIPT = join(import.meta.dirname, "killable_registry_host.ts");
// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

describe("a team lead of a host that was killed during its board call", () => {
	it("is restarted on the same session file, and its next board call gets the pending outcome", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const child = spawn(process.execPath, ["--import", RESOLVE_TS, SCRIPT, store], { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
		let output = "";
		child.stdout.on("data", (chunk: Buffer) => (output += chunk));
		child.stderr.on("data", (chunk: Buffer) => (output += chunk));
		const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
		expect(signal, output).toBe("SIGKILL");
		const threadId = /^THREAD (\S+)$/m.exec(output)![1]!;

		const run = await startRun(store);
		expect(run.host.steering.state().teamLeads).toEqual(["team-lead-7"]);
		await run.restart("team-lead-7");
		expect(opened.calls.map((call) => call.options.argv)).toEqual([["pi", "--mode", "rpc", "--session", TEAM_LEAD_FILE]]);
		const result = await dialog(opened.calls[0]!.process, "next", { action: "help" });
		expect(result.pending_outcomes).toEqual([{ request_id: "lost", action: "reply", thread_id: threadId, outcome: "outcome unknown: the host restarted during the call" }]);
	});
});
