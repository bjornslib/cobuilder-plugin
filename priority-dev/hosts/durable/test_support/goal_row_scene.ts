// The scene of the goal row (openrig-borrowings slice 28): the real oversight host, its web page and its Telegram gateway, offline. The engineer
// writes through `POST /api/answer` or a Telegram update, a scripted orchestrator starts team leads with `start_team_lead`, and each stop of a
// team lead reaches the orchestrator. `restart` closes the host and opens a new one on the same store.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message } from "@earendil-works/pi-ai";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { expect, onTestFinished } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { fakeNotifier } from "./attention_modules.ts";
import { sessionReadOf } from "./session_read_argv.ts";
import { loadAdmitHostInput } from "./host_modules.ts";
import { loadStartOversightHost, type StartOversightHost, toolResultTexts } from "./oversight_modules.ts";
import { READ_OUTPUT } from "./process_port.ts";
import { messageText, SCRIPTED_MODEL } from "./scripted_model.ts";
import { loadCreateRedactor, VAULT_DIR, vaultFile } from "./secret_sharing_modules.ts";
import type { TeamLeadRoute } from "./stop_delivery_modules.ts";
import { fakeTelegramApi, textUpdate } from "./telegram_channel_modules.ts";
import { loadServeTelegramJobs } from "./telegram_delivery_modules.ts";
import { context, isIdle, textsOf, waitUntil } from "./transcript_reader.ts";
import { loadServeWebPage } from "./web_channel_modules.ts";

const PAGE_TOKEN = "goal-row-page-token";
const ENGINEER = 4242;
const LEADS_DIR = "/tmp/priority-dev-goal-row";

/** A vault value with the characters that the block escapes, so a redaction that runs after the escape misses it. */
export const ODD_TOKEN = 'pw<live>&"9f3a-zz';
export const PLAIN_TOKEN = "tok-live-9f3a77c1d2";
const VAULT: Record<string, string> = { API_TOKEN: PLAIN_TOKEN, ODD_TOKEN };

/** One stop of a team lead. Omitted `response`, `sessionId`, and `leafId` get plain values. */
export type StopPlan = { response?: string; sessionId?: string; leafId?: string; reading?: "fails"; status?: "done"; session?: "unreadable" };

/** What the fake route answers for one done check, and the checks that it ran. `fails` makes the next run fail. */
export type FakeChecks = { calls: { childId: string; command: string }[]; state: "met" | "not met"; changed: string[]; fails: boolean; hold?: Promise<void> };

const leadFile = (childId: string) => `${LEADS_DIR}/${childId}.jsonl`;

/** The machine of the team leads: its port, and `plan`, which writes the session file of one stop and gives the leaf that the route reports. */
type LeadMachine = { port: ProcessPort; plan(childId: string, stop: StopPlan, n: number): string };

/** The machine of the team leads: the vault, the session files, and `priority read`. */
function leadMachine(): LeadMachine {
	const files = new Map<string, string>(Object.entries(VAULT).map(([name, value]) => [vaultFile(name), `${value}\n`]));
	const reads = new Map<string, { sessionId: string; leafId: string; fails: boolean; status?: string }>();
	const done = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" });
	const missing = (what: string) => ({ exitCode: 1, stdout: "", stderr: `${what}: No such file or directory` });
	const port: ProcessPort = {
		async run(argv) {
			if (argv[0] === "ls") return done(`${Object.keys(VAULT).join("\n")}\n`);
			const file = sessionReadOf(argv);
			if (file !== undefined) {
				const text = files.get(file);
				return text === undefined ? missing(argv[0] as string) : done(text);
			}
			const read = argv.includes("read") ? reads.get(argv.at(-1) as string) : undefined;
			if (read === undefined || read.fails) return missing("priority read");
			const status = read.status === undefined ? {} : { status: read.status, needs_human: false };
			return done(JSON.stringify({ ...READ_OUTPUT, session_id: read.sessionId, leaf_id: read.leafId, ...status }));
		},
	};
	return {
		port,
		/** Write the session file of one stop, and give the leaf that the route reports. */
		plan(childId: string, stop: StopPlan, n: number): string {
			const { response = `Response ${n} of ${childId}.`, sessionId = `session-${childId}`, leafId = `m${n}` } = stop;
			const header = { type: "session", version: 3, id: sessionId, cwd: "/work/app" };
			const message = { type: "message", id: leafId, message: { role: "assistant", content: [{ type: "text", text: response }] } };
			if (stop.session === "unreadable") files.delete(leadFile(childId));
			else files.set(leadFile(childId), `${JSON.stringify(header)}\n${JSON.stringify(message)}\n`);
			reads.set(leadFile(childId), { sessionId, leafId, fails: stop.reading === "fails", status: stop.status });
			return leafId;
		},
	};
}

type Script = { say: string[]; stop: string[]; requests: number; stopRequests: number; seen: string; gate?: Promise<void> };

/** The orchestrator: the next queued task of its kind of input becomes one `start_team_lead` call. */
function scriptedOrchestrator(script: Script): Models {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const router: FauxResponseFactory = async (context) => {
		const last = [...context.messages].reverse().find((message: Message) => message.role !== "system");
		const text = messageText(last);
		script.requests++;
		if (last?.role === "toolResult") return fauxAssistantMessage(fauxText("Done"));
		const isStop = text.startsWith("<team-lead-data") && text.includes("\nlastResponse:\n");
		if (isStop) script.stopRequests++;
		script.seen += `${text}\n`;
		if (script.gate !== undefined) {
			await script.gate;
			return fauxAssistantMessage(fauxText("Heard"));
		}
		const task = (isStop ? script.stop : script.say).shift();
		if (task === undefined) return fauxAssistantMessage(fauxText("Heard"));
		return fauxAssistantMessage(fauxToolCall("start_team_lead", { task }), { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 200 }, () => router));
	return models;
}

/** The route of the fake machine: `team-lead-1`, `team-lead-2`, and so on. */
function leadRoute(started: string[], checks: FakeChecks) {
	let handler: Parameters<TeamLeadRoute["onStop"]>[0] | undefined;
	const route: TeamLeadRoute = {
		async start(task) {
			started.push(task);
			const childId = `team-lead-${started.length}`;
			return { childId, sessionFile: leadFile(childId) };
		},
		onStop: (next) => void (handler = next),
		steer: async () => "queued",
		async restart() {},
		async runCheck(childId, command) {
			checks.calls.push({ childId, command });
			await checks.hold;
			if (checks.fails) throw new Error("bwrap: not found");
			return { state: checks.state, changed: checks.changed };
		},
	};
	return { route, stop: (childId: string, leafId: string) => handler!({ childId, leafId }) };
}

/** What outlives a restart of the host of one test. */
type Scene = { machine: LeadMachine; script: Script; started: string[]; checks: FakeChecks };

async function openRun(storeFile: string, { machine, script, started, checks }: Scene) {
	const lead = leadRoute(started, checks);
	const host = await (await loadStartOversightHost())({
		storeFile,
		model: SCRIPTED_MODEL,
		models: scriptedOrchestrator(script),
		route: lead.route,
		ports: machine.port,
		notifier: (await fakeNotifier(storeFile)).notifier,
		secrets: { vaultDir: VAULT_DIR, redactor: (await loadCreateRedactor())({ env: {} }) },
	} as Parameters<StartOversightHost>[0]);
	const web = await (await loadServeWebPage())({ host, storeFile, token: PAGE_TOKEN, port: 0 });
	const api = fakeTelegramApi();
	const telegram = await (await loadServeTelegramJobs())({ host, api: api.api, allow: new Set([ENGINEER]), log: () => {}, storeFile });
	let closed = false;
	const close = async () => {
		if (closed) return;
		closed = true;
		await telegram.close();
		await web.close();
		await host.harness.close(context);
	};
	return { host, web, api, lead, close };
}

/** One host with its page and its gateway, on a fresh store. It closes and goes at the end of the test. */
export async function goalRowScene() {
	const dir = await mkdtemp(join(tmpdir(), "goal-row-"));
	const storeFile = join(dir, "store.sqlite");
	const machine = leadMachine();
	const script: Script = { say: [], stop: [], requests: 0, stopRequests: 0, seen: "" };
	const started: string[] = [];
	const checks: FakeChecks = { calls: [], state: "met", changed: [], fails: false };
	const scene = { machine, script, started, checks };
	let run = await openRun(storeFile, scene);
	let stops = 0;
	let updates = 0;
	onTestFinished(async () => {
		await run.close();
		await rm(dir, { recursive: true, force: true });
	});
	const idle = () => waitUntil(() => isIdle(run.host.harness, run.host.orchestratorId), (value) => value);
	/** The orchestrator has taken an input that holds `text` and has ended its turn. */
	const taken = async (text: string) => {
		expect(await waitUntil(async () => script.seen, (seen) => seen.includes(text)), "the orchestrator took the input").toContain(text);
		await idle();
	};
	const inputs = () => textsOf(run.host.harness, run.host.orchestratorId, "user");
	const post = async (text: string, childId?: string) => {
		const response = await fetch(new URL("/api/answer", run.web.url), {
			method: "POST",
			headers: { authorization: `Bearer ${PAGE_TOKEN}`, "content-type": "application/json" },
			body: JSON.stringify({ text, requestId: `say-${++updates}`, ...(childId === undefined ? {} : { childId }) }),
		});
		expect(response.status).toBe(200);
	};
	/** After an input that starts a lead: the start has reached the route and its result the orchestrator. */
	const startedOne = async (task: string | undefined, before: number, send: () => Promise<void>, marker: string) => {
		if (task !== undefined) script.say.push(task);
		await send();
		await taken(marker);
		if (task === undefined) return undefined;
		expect(await waitUntil(async () => started.length, (count) => count > before), "the orchestrator started a team lead").toBe(before + 1);
		await idle();
		return `team-lead-${started.length}`;
	};

	return {
		started,
		checks,
		teamLeads: () => run.host.teamLeads(),
		/** The engineer writes on the web page, and the orchestrator starts one team lead with `task` when it is given. Gives the id of that team lead. */
		say: (text: string, task?: string, about?: string) => startedOne(task, started.length, () => post(text, about), text.split("\n")[0]!),
		/** The engineer writes on Telegram. With `forwarded`, the message is one that he sent on from another chat. */
		telegram: (text: string, task: string, forwarded: boolean | "via_bot" = false) =>
			startedOne(
				task,
				started.length,
				async () => {
					const update = textUpdate(9000 + ++updates, ENGINEER, text);
					if (forwarded) Object.assign(update.message!, forwarded === "via_bot" ? { via_bot: { id: 1, is_bot: true } } : { forward_origin: { type: "user" } });
					run.api.push(update);
				},
				text.split("\n")[0]!,
			),
		/** A host input that no channel of the engineer placed, with the same text that one of his would have. */
		async hostInput(text: string, task: string) {
			const admitHostInput = await loadAdmitHostInput();
			return startedOne(task, started.length, () => admitHostInput(run.host.harness, run.host.orchestratorId, text, `host-${++updates}`), text);
		},
		/** A stop of `childId`. Gives the text of its input. With `thenStart`, the orchestrator starts one more team lead in the turn of the stop. */
		async stop(childId: string, plan: StopPlan = {}, thenStart?: string) {
			const before = script.stopRequests;
			const count = started.length;
			if (thenStart !== undefined) script.stop.push(thenStart);
			const leafId = machine.plan(childId, plan, ++stops);
			await run.lead.stop(childId, leafId).catch((error: unknown) => {
				if (plan.session !== "unreadable") throw error;
			});
			await waitUntil(async () => script.stopRequests, (requests) => requests > before);
			await idle();
			if (thenStart !== undefined) await waitUntil(async () => started.length, (found) => found > count, 3000);
			await idle();
			const mine = (await inputs()).filter((text) => text.startsWith(`<team-lead-data childId="${childId}">`) && text.includes("\nlastResponse:\n"));
			expect(script.stopRequests, "the stop reached the orchestrator").toBe(before + 1);
			return mine.at(-1)!;
		},
		/** A stop of `childId` that reads done, and whose delivery may stay open: it does not wait for the stop input. */
		openStop(childId: string) {
			const leafId = machine.plan(childId, { status: "done" }, ++stops);
			void run.lead.stop(childId, leafId).catch(() => {});
		},
		/** The inputs of the orchestrator that give a stop of `childId`. */
		stopInputs: async (childId: string) => (await inputs()).filter((text) => text.startsWith(`<team-lead-data childId="${childId}">`) && text.includes("\nlastResponse:\n")),
		/** While the orchestrator is busy with another message, the engineer writes each of `texts`, so they all wait. The starts that follow name `tasks`, in order. */
		async sayWhileBusy(texts: string[], tasks: string[]) {
			let release = () => {};
			script.gate = new Promise<void>((resolve) => (release = resolve));
			await post("Wait for me.");
			await waitUntil(async () => script.seen, (seen) => seen.includes("Wait for me."));
			for (const text of texts) await post(text);
			script.say.push(...tasks);
			script.gate = undefined;
			release();
			await waitUntil(async () => started.length, (count) => count === tasks.length, 3000);
			await idle();
		},
		toolResults: () => toolResultTexts(run.host.harness, run.host.orchestratorId),
		/** Close the host, and open a new one on the same store. */
		async restart() {
			await run.close();
			run = await openRun(storeFile, scene);
		},
	};
}

/** The rows of one stop input before the words of the team lead. A lone `\r` or a line separator starts a row too. */
export function hostRows(input: string): string[] {
	const rows = input.split(/\r\n|[\n\r\u2028\u2029]/);
	const end = rows.indexOf("lastResponse:");
	expect(end, "the input holds the last response").toBeGreaterThan(0);
	return rows.slice(0, end);
}

const unescapeData = (text: string) => text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** The words of each goal row of a stop input: the escaped JSON string after `engineerGoal:`, without a leading `Goal:`. */
export function goalsOf(input: string): string[] {
	return hostRows(input)
		.filter((row) => row.startsWith("engineerGoal:"))
		.map((row) => {
			const json = row.slice("engineerGoal:".length).trim();
			expect(json, "no raw angle bracket in the goal row").not.toMatch(/[<>]/);
			return (JSON.parse(unescapeData(json)) as string).replace(/^Goal:/, "").trim();
		});
}
