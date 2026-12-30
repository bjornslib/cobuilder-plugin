import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { type ConversationId, defineDoc, type Harness } from "@earendil-works/pi-durable";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { isEngineerEntry } from "../engineer_channels/engineer_input.ts";
import { TOKEN_NAME } from "../repo_workspace/repo_git.ts";
import { serveWebPage } from "../engineer_channels/web_gateway.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { submitText } from "../orchestrator_board/board_scene.ts";
import { readEntries } from "../telegram_delivery/engineer_message.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { ASKED_TEXT, askedSteer } from "../test_support/engineer_press_scene.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost, type StartOversightHost, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, OTHER_NAME, VAULT_DIR, VAULT_FILES } from "../test_support/secret_sharing_modules.ts";
import { loadReplyAskGate, sessionTextAt } from "../test_support/steer_gate_modules.ts";
import { steerTextOf } from "../test_support/steer_message.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import { context, textsOf } from "../test_support/transcript_reader.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { adoptTeamLeads, saveTeamLeadRecord } from "./team_lead_records.ts";

// Slice 11 of openrig-borrowings: a record saved before the grant rule starts with no secret, and an old repo job does not start.
// Real Durable, the real oversight host, the real RPC route, and the real web gateway. Only the process `open` and the machine commands are fakes.

beforeEach(() => resetOpened());

const TIMEOUT = 90_000;
const JOBS = "/studio/jobs";
const REPOS = "/studio/repos";
const MIRROR = `${REPOS}/acme/app.git`;
const TASK = `Fix the build in repo:acme/app with secret:${OTHER_NAME}`;
const SANDBOX = { readOnly: ["/home/lightning/.nvm"], nvmDir: "/home/lightning/.nvm", agentTemplateDir: "/home/lightning/team-lead-agent" };
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/.env", piPath: "/home/lightning/pi", piArgs: ["--model", "some/model"], sandbox: SANDBOX };

type StartOptions = Parameters<StartOversightHost>[0];
type Stored = { childId: string; task: string; sessionFile: string; secrets: string[]; writable: string[]; startedAt: number; name?: string; grantRule?: number; noRestart?: string };

/** A second view of the document that the host keeps, so a test reads what is saved and not what a route was given. */
const Records = defineDoc<{ leads: Record<string, Stored> }>({ kind: "priority.team_lead_records", version: 1, scope: "session", initial: () => ({ leads: {} }), checkpointWhen: () => false });
const stored = async (harness: Harness) => (await harness.snapshot(Records, BACKGROUND_CONTEXT))?.leads ?? {};

/** A record as the host saved it before the grant rule: no mark. `writable` holds the mirror for a repo job. */
const record = (childId: string, extra: Partial<Stored> = {}): Stored => ({
	childId,
	task: TASK,
	sessionFile: `${JOBS}/${childId}/session/${childId}.jsonl`,
	secrets: [OTHER_NAME, TOKEN_NAME],
	writable: [],
	startedAt: 111,
	name: childId,
	...extra,
});
const OLD = record("team-lead-plain");
const OLD_JOB = record("team-lead-job", { writable: [MIRROR], startedAt: 222 });
const MARKED = record("team-lead-marked", { grantRule: 1, startedAt: 333 });

const storeFile = () => join(mkdtempSync(join(tmpdir(), "old-records-")), "store.sqlite");

/** An orchestrator that calls `restart_team_lead` for "RESTART <id>" and `steer_team_lead` for "STEER <id>". */
function toolModel(): Models {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const router: FauxResponseFactory = ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const [verb, childId] = last?.role === "user" ? messageText(last).split(" ") : [];
		if (verb === "RESTART") return fauxAssistantMessage(fauxToolCall("restart_team_lead", { childId: childId! }), { stopReason: "toolUse" });
		if (verb === "STEER") return fauxAssistantMessage(fauxToolCall("steer_team_lead", { childId: childId!, text: "Go on." }), { stopReason: "toolUse" });
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 100 }, () => router));
	return models;
}

/** One host run on `store` with the real RPC route, a sandbox, and repo mirrors. `files` holds the vault and the session files. */
async function startRun(store: string, o: { files?: Record<string, string>; models?: Models; gate?: unknown } = {}) {
	const files = o.files ?? { ...VAULT_FILES };
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => (sessionReadOf(argv) !== undefined || argv[0] === "test" ? undefined : { exitCode: 0, stdout: argv.includes("symbolic-ref") ? "main\n" : "", stderr: "" }),
	});
	const create = await loadCreateRpcTeamLeadRoute();
	const route = create({ machine, sessionDir: "/tmp/priority-dev", jobsRoot: JOBS, launch: LAUNCH, repos: { reposRoot: REPOS } });
	const host = await (await loadStartOversightHost())({
		storeFile: store,
		model: SCRIPTED_MODEL,
		models: o.models ?? toolModel(),
		route,
		ports: fakeProcessPort(files, STEERABLE_READ_OUTPUT).port,
		notifier: (await fakeNotifier(store)).notifier,
		now: () => 111,
		secrets: { vaultDir: VAULT_DIR, redactor: (await loadCreateRedactor())({ env: {} }) },
		...(o.gate === undefined ? {} : { gate: o.gate }),
	} as StartOptions);
	let closed = false;
	const close = async () => {
		if (!closed) await host.harness.close(context);
		closed = true;
	};
	onTestFinished(close);
	/** One turn of the orchestrator, and the result of the tool that it called. */
	const call = async (verb: "RESTART" | "STEER", childId: string) => {
		const view = await submitText(host.harness, host.orchestratorId, `${verb} ${childId}`);
		const result = view.messages.filter((message) => message.role === "toolResult").at(-1);
		if (result?.role !== "toolResult") throw new Error("The call has no tool result");
		return { isError: result.isError === true, text: messageText(result) };
	};
	const inputs = () => textsOf(host.harness, host.orchestratorId, "user");
	return { host, close, call, inputs, files };
}

type Run = Awaited<ReturnType<typeof startRun>>;

/** A store that holds `records` as an earlier host wrote them. */
async function seeded(...records: Stored[]) {
	const store = storeFile();
	const host = await (await loadStartOversightHost())({
		storeFile: store,
		model: SCRIPTED_MODEL,
		models: toolModel(),
		route: fakeRoute().route,
		ports: fakeProcessPort({}).port,
		notifier: (await fakeNotifier(store)).notifier,
		now: () => 111,
	} as StartOptions);
	for (const one of records) await saveTeamLeadRecord(host.harness, one as Parameters<typeof saveTeamLeadRecord>[1]);
	await host.harness.close(context);
	return store;
}

/** The argument list of each opened process. A secret that a lead starts with is one argument of its own: its name. */
const argvOfOpened = () => opened.calls.map((one) => [...one.options.argv]);
const namesNoSecret = (argv: string[]) => {
	expect(argv).not.toContain(TOKEN_NAME);
	expect(argv).not.toContain(OTHER_NAME);
};

describe("a stored record with no grant mark", () => {
	it("is saved with no secret and the mark; an old repo job also gets why it never starts; a marked record stays as it was", { timeout: TIMEOUT }, async () => {
		const run = await startRun(await seeded(OLD, OLD_JOB, MARKED));
		const leads = await stored(run.host.harness);
		expect(leads[OLD.childId]).toMatchObject({ secrets: [], grantRule: 1 });
		expect(leads[OLD.childId]!.noRestart).toBeUndefined();
		expect(leads[OLD_JOB.childId]).toMatchObject({ secrets: [], grantRule: 1 });
		expect(leads[OLD_JOB.childId]!.noRestart).toEqual(expect.stringMatching(/\S/));
		expect(leads[MARKED.childId]).toEqual(MARKED);
	});

	it("starts again with no secret and no token, while a marked record keeps both", { timeout: TIMEOUT }, async () => {
		const store = await seeded(OLD, MARKED);
		await (await startRun(store)).close();
		// A second host run: what it starts comes from the store alone.
		const run = await startRun(store);
		expect((await run.call("RESTART", OLD.childId)).isError).toBe(false);
		expect((await run.call("RESTART", MARKED.childId)).isError).toBe(false);
		const [old, marked] = argvOfOpened();
		expect(old).toContain(OLD.sessionFile);
		namesNoSecret(old!);
		expect(marked).toContain(TOKEN_NAME);
		expect(marked).toContain(OTHER_NAME);
	});

	it("of a repo job starts no process at restart_team_lead or at a steer, and each reply says why", { timeout: TIMEOUT }, async () => {
		const gate = () => ({ verdict: "ALLOW", ruleId: "test", actionHash: "action", readingHash: "reading" });
		const store = await seeded(OLD_JOB);
		await (await startRun(store, { gate })).close();
		const run = await startRun(store, { gate });
		const why = (await stored(run.host.harness))[OLD_JOB.childId]!.noRestart;
		expect(why).toEqual(expect.stringMatching(/\S/));
		for (const verb of ["RESTART", "STEER"] as const) {
			const result = await run.call(verb, OLD_JOB.childId);
			expect(result.isError, `${verb}: ${result.text}`).toBe(true);
			expect(result.text, verb).toContain(why);
		}
		expect(opened.calls).toHaveLength(0);
	});

	it("of no repo job starts at a steer with no secret, and gets the steer", { timeout: TIMEOUT }, async () => {
		const gate = () => ({ verdict: "ALLOW", ruleId: "test", actionHash: "action", readingHash: "reading" });
		const run = await startRun(await seeded(OLD), { gate });
		const called = run.call("STEER", OLD.childId);
		await vi.waitFor(() => expect(opened.calls[0]?.process.written).toHaveLength(1), 10_000);
		opened.calls[0]!.process.emitStdout(`${JSON.stringify({ type: "response", command: "prompt", success: true, data: { disposition: "started" } })}\n`);
		expect((await called).isError).toBe(false);
		namesNoSecret(argvOfOpened()[0]!);
	});
});

describe("the message about a reset record", () => {
	it("is one host input for each reset record, with the request id grant-reset:<childId>, also after a second restart", { timeout: TIMEOUT }, async () => {
		const store = await seeded(OLD, OLD_JOB, MARKED);
		const about = (texts: string[], childId: string) => texts.filter((text) => text.includes(childId));
		const first = await startRun(store);
		await vi.waitFor(async () => expect(about(await first.inputs(), OLD_JOB.childId)).toHaveLength(1), 10_000);
		for (const lead of [OLD, OLD_JOB]) {
			const [message, ...more] = about(await first.inputs(), lead.childId);
			expect(more).toEqual([]);
			expect(message).toContain(OTHER_NAME);
			expect(message).toContain(TOKEN_NAME);
		}
		expect(about(await first.inputs(), MARKED.childId)).toEqual([]);
		// A host line is never an input of the engineer, so the names in it grant nothing.
		const entries = await readEntries(first.host.harness, first.host.orchestratorId, 0);
		expect(entries.filter(isEngineerEntry)).toEqual([]);
		await first.close();

		await (await startRun(store)).close();
		const third = await startRun(store);
		for (const lead of [OLD, OLD_JOB]) await admitHostInput(third.host.harness, third.host.orchestratorId, `probe ${lead.childId}`, `grant-reset:${lead.childId}`);
		await submitText(third.host.harness, third.host.orchestratorId, "ping");
		const texts = await third.inputs();
		expect(texts).toContain("ping");
		expect(about(texts, OLD.childId)).toHaveLength(1);
		expect(about(texts, OLD_JOB.childId)).toHaveLength(1);
		expect(texts.filter((text) => text.startsWith("probe "))).toEqual([]);
	});

	it("shows on the web page, and names the team lead and what was dropped", { timeout: TIMEOUT }, async () => {
		const store = await seeded(OLD);
		const run = await startRun(store);
		await vi.waitFor(async () => {
			const { messages } = await webPageState(run.host, store);
			const shown = messages.filter((message) => message.kind === "host" && message.text.includes(OLD.childId));
			expect(shown).toHaveLength(1);
			expect(shown[0]!.text).toContain(OTHER_NAME);
			expect(shown[0]!.text).toContain(TOKEN_NAME);
		}, 10_000);
	});
});

describe("adoptTeamLeads", () => {
	it("gives the route each record with what is left of it, and returns what it dropped", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const run = await startRun(store);
		for (const one of [OLD, OLD_JOB, MARKED]) await saveTeamLeadRecord(run.host.harness, one as Parameters<typeof saveTeamLeadRecord>[1]);
		const given: Stored[] = [];
		const route = { adopt: async (one: Stored) => void given.push(one) } as unknown as TeamLeadRoute;
		const reset = (await adoptTeamLeads(run.host.harness, route, () => {})) as unknown as { childId: string; secrets: string[]; repoJob: boolean }[];
		expect(reset).toEqual([
			{ childId: OLD.childId, secrets: OLD.secrets, repoJob: false },
			{ childId: OLD_JOB.childId, secrets: OLD_JOB.secrets, repoJob: true },
		]);
		expect(given.map((one) => [one.childId, one.secrets])).toEqual([
			[OLD.childId, []],
			[OLD_JOB.childId, []],
			[MARKED.childId, MARKED.secrets],
		]);
		expect(await adoptTeamLeads(run.host.harness, route, () => {}), "a saved reset is not reported again").toEqual([]);
	});

	it("tells of a reset before it saves the record, so a host that dies between the two tells it again", { timeout: TIMEOUT }, async () => {
		const run = await startRun(storeFile());
		await saveTeamLeadRecord(run.host.harness, OLD as Parameters<typeof saveTeamLeadRecord>[1]);
		const route = { adopt: async () => {} } as unknown as TeamLeadRoute;
		const died = adoptTeamLeads(run.host.harness, route, () => {}, async () => Promise.reject(new Error("the host died")));
		await expect(died).rejects.toThrow("the host died");
		expect((await stored(run.host.harness))[OLD.childId]).toEqual(OLD);
		const told: string[] = [];
		await adoptTeamLeads(run.host.harness, route, () => {}, async (reset) => void told.push(reset.childId));
		expect(told).toEqual([OLD.childId]);
	});
});

describe("a team lead that this host starts", () => {
	it("is saved with the mark, and keeps its secrets through two host restarts", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const first = await startRun(store);
		const { childId } = await first.host.startTeamLead(`Fix the reader with secret:${OTHER_NAME}`);
		expect((await stored(first.host.harness))[childId]).toMatchObject({ secrets: [OTHER_NAME], grantRule: 1 });
		await first.close();
		resetOpened();
		const second = await startRun(store);
		await second.call("RESTART", childId);
		expect(argvOfOpened()[0]).toContain(OTHER_NAME);
		await second.close();
		resetOpened();
		const third = await startRun(store);
		expect((await stored(third.host.harness))[childId]).toMatchObject({ secrets: [OTHER_NAME], grantRule: 1 });
		await third.call("RESTART", childId);
		expect(argvOfOpened()[0]).toContain(OTHER_NAME);
		expect((await third.inputs()).filter((text) => !text.startsWith("RESTART "))).toEqual([]);
	});

	it("is saved with the mark also when its route never calls onStarted", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const host = await (await loadStartOversightHost())({
			storeFile: store,
			model: SCRIPTED_MODEL,
			models: toolModel(),
			route: fakeRoute().route,
			ports: fakeProcessPort({}).port,
			notifier: (await fakeNotifier(store)).notifier,
			now: () => 111,
		} as StartOptions);
		onTestFinished(() => host.harness.close(context));
		const { childId } = await host.startTeamLead("Fix the reader");
		expect((await stored(host.harness))[childId]).toMatchObject({ grantRule: 1 });
	});
});

/** A first host run that leaves one open attention item for a team lead, then saves its record as an old one, and ends. */
async function openItemOfOldLead(writable: string[]) {
	const store = storeFile();
	const files: Record<string, string> = { ...VAULT_FILES };
	const report = await loadWaitingWorkReport();
	const items = () => report(store).attention as { actionHash: string }[];
	const models = () => steeringModel((stop, index) => (index === 0 ? askedSteer(stop) : undefined)).models;
	const gate = await loadReplyAskGate();
	const first = await startRun(store, { files, models: models(), gate });
	const { childId, sessionFile } = await first.host.startTeamLead(`Fix the reader with secret:${OTHER_NAME}`);
	files[sessionFile] = sessionTextAt();
	opened.calls[0]!.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
	await vi.waitFor(() => expect(items()).toHaveLength(1), 10_000);
	const { grantRule: _mark, ...saved } = (await stored(first.host.harness))[childId]!;
	await saveTeamLeadRecord(first.host.harness, { ...saved, writable } as Parameters<typeof saveTeamLeadRecord>[1]);
	await first.close();
	resetOpened();
	return { store, files, childId, items, actionHash: items()[0]!.actionHash, second: () => startRun(store, { files, models: models(), gate }) };
}

/** The press of the page on the item, through the real gateway. */
async function pressOverHttp(run: Run, store: string, actionHash: string): Promise<unknown> {
	const gateway = await serveWebPage({ host: run.host as never, storeFile: store, token: "page-token", port: 0 });
	onTestFinished(() => gateway.close());
	const res = await fetch(new URL("/api/item", gateway.url), { method: "POST", headers: { authorization: "Bearer page-token" }, body: JSON.stringify({ actionHash, decision: "allow" }) });
	return res.json();
}

describe("Allow on the item of an old record", () => {
	it("of a repo job answers error with the reason, starts no process, and keeps the item", { timeout: TIMEOUT }, async () => {
		const o = await openItemOfOldLead([MIRROR]);
		const run = await o.second();
		const why = (await stored(run.host.harness))[o.childId]!.noRestart;
		expect(why).toEqual(expect.stringMatching(/\S/));
		expect(await pressOverHttp(run, o.store, o.actionHash)).toEqual({ outcome: "error", reason: why });
		expect(opened.calls).toHaveLength(0);
		expect(o.items()).toHaveLength(1);
	});

	it("of no repo job starts the lead with no secret and sends; a start that only fails gives no reason", { timeout: TIMEOUT }, async () => {
		const o = await openItemOfOldLead([]);
		const run = await o.second();
		opened.failWith = new Error("fake: the machine did not start the lead");
		expect(await pressOverHttp(run, o.store, o.actionHash)).toEqual({ outcome: "error" });
		expect(o.items()).toHaveLength(1);

		opened.failWith = undefined;
		resetOpened();
		const pressed = pressOverHttp(run, o.store, o.actionHash);
		await vi.waitFor(() => expect(opened.calls[0]?.process.written).toHaveLength(1), 10_000);
		expect(steerTextOf((JSON.parse(opened.calls[0]!.process.written[0]!) as { message: string }).message)).toBe(ASKED_TEXT);
		opened.calls[0]!.process.emitStdout(`${JSON.stringify({ type: "response", command: "prompt", success: true, data: { disposition: "started" } })}\n`);
		expect(await pressed).toEqual({ outcome: "sent" });
		namesNoSecret(argvOfOpened()[0]!);
		expect(o.items()).toEqual([]);
	});
});
