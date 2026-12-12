import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadAdmitHostInput, loadStartHost, loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { DELEGATE_PHRASE, SCRIPTED_MODEL, scriptedModel, TASK_INTRO, type ScriptedModel } from "../test_support/scripted_model.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { ATTENTION_ITEM, PENDING_STEER, seedWaitingDocuments } from "../test_support/waiting_work_documents.ts";
import { FIXTURE_ORCHESTRATOR_ID, FIXTURE_TEAM_LEAD_ID } from "../test_support/waiting_work_store.ts";

const FIXTURE = join(import.meta.dirname, "fixtures", "store.sqlite");
const SCRIPT = join(import.meta.dirname, "waiting_work_report.ts");
const SLOW = 40_000;

let dir: string;
let model: ScriptedModel;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "waiting-work-report-"));
	model = scriptedModel();
});

afterEach(async () => {
	model.releaseTeamLead();
	model.releaseOrchestratorReport();
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function fixtureCopy(): Promise<string> {
	const file = join(dir, "store.sqlite");
	await copyFile(FIXTURE, file);
	return file;
}

async function sha(file: string): Promise<string | undefined> {
	return createHash("sha256").update(await readFile(file).catch(() => Buffer.alloc(0))).digest("hex");
}

/** The bytes of the store file and of its write-ahead log, which a live host keeps. */
const storeBytes = async (file: string) => [await sha(file), await sha(`${file}-wal`)];

function runCli(args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
	return new Promise((resolve) => {
		execFile(process.execPath, [SCRIPT, ...args], { timeout: 30_000 }, (error, stdout, stderr) => {
			const code = error === null ? 0 : typeof error.code === "number" ? error.code : null;
			resolve({ code, stdout, stderr });
		});
	});
}

const FIXTURE_CONVERSATIONS = [
	{ id: FIXTURE_ORCHESTRATOR_ID, role: "orchestrator", busy: false },
	{ id: FIXTURE_TEAM_LEAD_ID, role: "team_lead", busy: false },
];

describe("waitingWorkReport on the fixture store", () => {
	it("lists the orchestrator and the team lead, with their roles and an idle flag", async () => {
		const waitingWorkReport = await loadWaitingWorkReport();
		expect(waitingWorkReport(await fixtureCopy()).conversations).toEqual(FIXTURE_CONVERSATIONS);
	});

	it("lists the pending steer, and leaves out the steer that was already sent", async () => {
		const waitingWorkReport = await loadWaitingWorkReport();
		expect(waitingWorkReport(await fixtureCopy()).pendingSteers).toEqual([PENDING_STEER]);
	});

	it("lists the attention item", async () => {
		const waitingWorkReport = await loadWaitingWorkReport();
		expect(waitingWorkReport(await fixtureCopy()).attention).toEqual([ATTENTION_ITEM]);
	});

	it("has exactly the keys conversations, pendingSteers, and attention, and each conversation has id, role, and busy", async () => {
		const waitingWorkReport = await loadWaitingWorkReport();
		const report = waitingWorkReport(await fixtureCopy());
		expect(Object.keys(report).sort()).toEqual(["attention", "conversations", "pendingSteers"]);
		for (const conversation of report.conversations) expect(Object.keys(conversation).sort()).toEqual(["busy", "id", "role"]);
	});

	it("does not change the bytes of the store file", async () => {
		const waitingWorkReport = await loadWaitingWorkReport();
		const file = await fixtureCopy();
		const before = await sha(file);
		waitingWorkReport(file);
		waitingWorkReport(file);
		expect(await sha(file)).toBe(before);
		expect(await sha(file)).toBe(await sha(FIXTURE));
	});

	it("fails on a store file that does not exist, and does not create it", async () => {
		const waitingWorkReport = await loadWaitingWorkReport();
		const missing = join(dir, "missing.sqlite");
		expect(() => waitingWorkReport(missing)).toThrow();
		await expect(stat(missing)).rejects.toThrow();
	});
});

describe("waitingWorkReport on a store with no steer and no attention item", () => {
	it("gives the orchestrator and two empty lists", async () => {
		const waitingWorkReport = await loadWaitingWorkReport();
		const startHost = await loadStartHost();
		const file = join(dir, "bare.sqlite");
		const host = await startHost({ storeFile: file, model: SCRIPTED_MODEL, models: model.models });
		await host.harness.close(context);
		expect(waitingWorkReport(file)).toEqual({
			conversations: [{ id: host.orchestratorId, role: "orchestrator", busy: false }],
			pendingSteers: [],
			attention: [],
		});
	});
});

describe("the waiting_work_report command", () => {
	it("prints the report of a store given as a plain argument as JSON, and exits 0", async () => {
		const waitingWorkReport = await loadWaitingWorkReport();
		const file = await fixtureCopy();
		const { code, stdout } = await runCli([file]);
		expect(code).toBe(0);
		expect(JSON.parse(stdout)).toEqual(waitingWorkReport(file));
		expect(JSON.parse(stdout).conversations).toEqual(FIXTURE_CONVERSATIONS);
	});

	it("takes the store as `--store <file>`, the form of contracts.md", async () => {
		const file = await fixtureCopy();
		const { code, stdout } = await runCli(["--store", file]);
		expect(code).toBe(0);
		expect(JSON.parse(stdout).pendingSteers).toEqual([PENDING_STEER]);
	});

	it("does not change the bytes of the store file", async () => {
		const file = await fixtureCopy();
		const before = await sha(file);
		const { code } = await runCli([file]);
		expect(code).toBe(0);
		expect(await sha(file)).toBe(before);
	});

	it("exits non-zero on a missing store file, and does not create it", async () => {
		await loadWaitingWorkReport(); // a missing script also exits non-zero; this pins that the module exists first
		const missing = join(dir, "missing.sqlite");
		const { code } = await runCli([missing]);
		expect(code).not.toBe(0);
		expect(code).not.toBeNull();
		await expect(stat(missing)).rejects.toThrow();
	});
});

describe("a report beside a running host", () => {
	async function delegateWithHeldTeamLead() {
		const startHost = await loadStartHost();
		const admitHostInput = await loadAdmitHostInput();
		const file = join(dir, "live.sqlite");
		const host = await startHost({ storeFile: file, model: SCRIPTED_MODEL, models: model.models });
		open.push(host.harness);
		model.holdTeamLead();
		await admitHostInput(host.harness, host.orchestratorId, `Please ${DELEGATE_PHRASE} now`, "live-delegate-1");
		await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.includes("Delegated."),
		);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle);
		await waitUntil(
			async () => model.calls.some((call) => call.lastText.startsWith(TASK_INTRO)),
			(started) => started,
		);
		await new Promise((resolve) => setTimeout(resolve, 300));
		await seedWaitingDocuments(host.harness);
		return { host, file, admitHostInput };
	}

	it(
		"shows the working team lead as busy and the idle orchestrator as not busy",
		async () => {
			const waitingWorkReport = await loadWaitingWorkReport();
			const { host, file } = await delegateWithHeldTeamLead();
			const report = waitingWorkReport(file);
			const byRole = Object.fromEntries(report.conversations.map((conversation) => [conversation.role, conversation]));
			expect(report.conversations).toHaveLength(2);
			expect(byRole.orchestrator).toEqual({ id: host.orchestratorId, role: "orchestrator", busy: false });
			expect(byRole.team_lead?.busy).toBe(true);
			expect(report.pendingSteers).toEqual([PENDING_STEER]);
			expect(report.attention).toEqual([ATTENTION_ITEM]);
		},
		SLOW,
	);

	it(
		"shows an orchestrator that works on a report as busy and the finished team lead as not busy",
		async () => {
			const waitingWorkReport = await loadWaitingWorkReport();
			const startHost = await loadStartHost();
			const admitHostInput = await loadAdmitHostInput();
			const file = join(dir, "busy.sqlite");
			const host = await startHost({ storeFile: file, model: SCRIPTED_MODEL, models: model.models });
			open.push(host.harness);
			model.holdOrchestratorReport();
			await admitHostInput(host.harness, host.orchestratorId, `Please ${DELEGATE_PHRASE} now`, "busy-delegate-1");
			await waitUntil(
				async () => model.calls.some((call) => call.lastText.startsWith("[Agent result]")),
				(held) => held,
			);
			await new Promise((resolve) => setTimeout(resolve, 300));
			const byRole = Object.fromEntries(waitingWorkReport(file).conversations.map((conversation) => [conversation.role, conversation]));
			expect(byRole.orchestrator?.busy).toBe(true);
			expect(byRole.team_lead?.busy).toBe(false);
		},
		SLOW,
	);

	it(
		"succeeds in this process and in a second process, and changes neither the store file nor its log",
		async () => {
			const waitingWorkReport = await loadWaitingWorkReport();
			const { file } = await delegateWithHeldTeamLead();
			const before = await storeBytes(file);
			const inProcess = waitingWorkReport(file);
			const { code, stdout } = await runCli([file]);
			expect(code).toBe(0);
			expect(JSON.parse(stdout)).toEqual(inProcess);
			expect(await storeBytes(file)).toEqual(before);
		},
		SLOW,
	);

	it(
		"does not block the host: reports taken while it writes all succeed, and the host answers every input once",
		async () => {
			const waitingWorkReport = await loadWaitingWorkReport();
			const { host, file, admitHostInput } = await delegateWithHeldTeamLead();
			model.releaseTeamLead();
			await admitHostInput(host.harness, host.orchestratorId, "ping one", "live-ping-1");
			await admitHostInput(host.harness, host.orchestratorId, "ping two", "live-ping-2");
			for (let round = 0; round < 3; round += 1) {
				const { code, stdout } = await runCli([file]);
				expect(code, `report ${round} exits 0`).toBe(0);
				expect(JSON.parse(stdout).conversations).toHaveLength(2);
				expect(waitingWorkReport(file).conversations).toHaveLength(2);
			}
			const answers = await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "assistant"),
				(texts) => ["Report received.", "Heard: ping one", "Heard: ping two"].every((answer) => texts.includes(answer)),
				20_000,
			);
			for (const answer of ["Report received.", "Heard: ping one", "Heard: ping two"]) {
				expect(answers.filter((text) => text === answer), `${answer} once`).toHaveLength(1);
			}
			const settled = await waitUntil(
				() => isIdle(host.harness, host.orchestratorId),
				(idle) => idle,
			);
			expect(settled).toBe(true);
			expect(waitingWorkReport(file).conversations.every((conversation) => !conversation.busy)).toBe(true);
		},
		SLOW,
	);
});
