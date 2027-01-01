import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { leadThreadEntries } from "../conversation_view/lead_thread_entries.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { createRedactor, type Redactor } from "../secret_sharing/secret_redaction.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { stopReadStatesOf } from "../waiting_lead/waiting_state.ts";
import { liveValues, waitingWorkReport } from "../waiting_work_report/waiting_work_report.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

// A turn that the model provider ends is a failure, not an answer. On 2026-12-31 a 429 gave an empty reply that the page showed as done.

const TIMEOUT = 60_000;
const RATE_LIMIT = '429 {"status":429,"title":"Too Many Requests"}';

const line = (value: unknown) => `${JSON.stringify(value)}\n`;
const HEADER = { type: "session", version: 3, id: "lead-session", cwd: "/work/app" };
const message = (id: string, body: object) => ({ type: "message", id, timestamp: new Date().toISOString(), message: { role: "assistant", ...body } });
const answered = message("m1", { content: [{ type: "text", text: "I look for pi first." }], stopReason: "stop" });
const failed = (errorMessage?: string, content: unknown[] = []) => message("m2", { content, stopReason: "error", errorMessage });
const session = (...entries: object[]) => [HEADER, ...entries].map(line).join("");

describe("the provider failure of a Pi session", () => {
	it.each([
		["rate limit", RATE_LIMIT],
		["no credit", "402 Insufficient credits. Add more at https://openrouter.ai/settings/credits"],
		["no credit", "429 You exceeded your current quota: insufficient_quota"],
		["key refused", "401 No auth credentials found"],
		["unavailable", "503 Service Unavailable"],
		["unavailable", "529 Overloaded"],
		["unavailable", "fetch failed"],
		["other", "400 The model does not take images"],
		["other", "The answer held 503 tokens too many"],
	])("is of the kind %s for: %s", (kind, text) => {
		expect(piSession.providerFailure(session(answered, failed(text)))).toEqual({ kind, message: text });
	});

	it("is there with no message of the provider", () => {
		expect(piSession.providerFailure(session(failed()))).toEqual({ kind: "other", message: "The provider gave no message." });
	});

	it("is not there after a later answer, a finished answer, or no answer", () => {
		expect(piSession.providerFailure(session(failed(RATE_LIMIT), answered))).toBeUndefined();
		expect(piSession.providerFailure(session(answered))).toBeUndefined();
		expect(piSession.providerFailure(session())).toBeUndefined();
	});
});

/** The host over the real route. The newest entry of the session is a failure until `recover`. `reads` counts the runs of `priority read`. */
async function openScene(options: { errorMessage?: string; secrets?: { vaultDir: string; redactor: Redactor } } = {}) {
	resetOpened();
	let text = session(answered, failed(options.errorMessage ?? RATE_LIMIT));
	let reads = 0;
	const ran = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" });
	const ports: ProcessPort = {
		async run(argv) {
			if (sessionReadOf(argv) !== undefined) return ran(text);
			if (!argv.includes("read")) return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
			reads += 1;
			return ran(JSON.stringify({ session_id: "lead-session", leaf_id: piSession.newestLeafId(text), brief: "none", status: "done", needs_human: false, priority: "P2", steps: [], abstain: null }));
		},
	};
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, { run: async (argv: string[]) => (sessionReadOf(argv) !== undefined ? ran(text) : undefined) });
	const route = (await loadCreateRpcTeamLeadRoute())({ machine, sessionDir: "/tmp/priority-dev-provider-failure" } as never) as TeamLeadRoute;
	const storeFile = join(mkdtempSync(join(tmpdir(), "provider-failure-")), "store.sqlite");
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: gatedModel().models,
		route,
		ports,
		notifier: (await fakeNotifier(storeFile)).notifier,
		...(options.secrets === undefined ? {} : { secrets: options.secrets }),
	});
	onTestFinished(() => host.harness.close(context));
	const { childId } = await host.startTeamLead("Fix the reader queue");
	return {
		host,
		storeFile,
		reads: () => reads,
		recover: () => void (text = session(answered, failed(options.errorMessage ?? RATE_LIMIT), message("m3", { content: [{ type: "text", text: "Done now." }], stopReason: "stop" }))),
		settle: () => opened.calls[0]!.process.emitStdout(line({ type: "agent_settled" })),
		async inputs(count: number) {
			const inputs = () => textsOf(host.harness, host.orchestratorId, "user");
			await waitUntil(inputs, (found) => found.length >= count, 5000);
			await waitUntil(() => isIdle(host.harness, host.orchestratorId), (value) => value, 5000);
			return inputs();
		},
		thread: (count: number) => waitUntil(async () => (await leadThreadEntries(host)).get(childId) ?? [], (entries) => entries.length >= count, 5000),
		row: async () => (await webPageState(host, storeFile)).teamLeads.find((lead) => lead.id === childId),
	};
}

describe("a stop that the model provider caused", () => {
	beforeEach(() => resetOpened());

	it("says so to the orchestrator, in the lead thread, and on the page, with no reading", { timeout: TIMEOUT }, async () => {
		const scene = await openScene();
		scene.settle();
		const [input = ""] = await scene.inputs(1);
		expect(input).toContain("providerFailure:");
		expect(input).toContain("rate limit");
		expect(input).toContain("Too Many Requests");
		expect(input).not.toContain("I look for pi first.");
		const [entry] = await scene.thread(1);
		expect(entry).toMatchObject({ kind: "stop", text: expect.stringContaining("rate limit") });
		expect(await scene.row()).toMatchObject({ status: "provider failed", reading: { state: "not read", provider: "rate limit" } });
		expect(scene.reads(), "a failure needs no reading, which costs a model call").toBe(0);
	});

	it("is over at the next answer", { timeout: TIMEOUT }, async () => {
		const scene = await openScene();
		scene.settle();
		await scene.inputs(1);
		scene.recover();
		scene.settle();
		expect((await scene.inputs(2)).at(-1)).not.toContain("providerFailure:");
		await waitUntil(scene.row, (row) => row?.reading?.state === "read", 5000);
		expect(await scene.row()).toMatchObject({ status: "done", reading: { state: "read" } });
	});

	it("redacts a known secret from the provider error message in the lead thread, waiting reading, web page state, and host record", { timeout: TIMEOUT }, async () => {
		const secret = "nvapi-secret-9f3a77c1d2e840";
		const redactor = createRedactor({ env: { NVIDIA_API_KEY: secret }, keyNames: ["NVIDIA_API_KEY"] });
		const scene = await openScene({
			errorMessage: `401 Incorrect API key provided: ${secret}`,
			secrets: { vaultDir: "/tmp/unused-vault", redactor },
		});
		scene.settle();
		const [input = ""] = await scene.inputs(1);
		expect(input).not.toContain(secret);
		expect(input).toContain("[secret]");

		const thread = await scene.thread(1);
		expect(JSON.stringify(thread)).not.toContain(secret);
		expect(thread[0]!.text).toContain("[secret]");

		const readStates = await stopReadStatesOf(scene.host.harness);
		expect(JSON.stringify(readStates)).not.toContain(secret);
		const waitingDocs = liveValues(scene.storeFile, ["priority.waiting_leads"]);
		expect(JSON.stringify(waitingDocs)).not.toContain(secret);

		const pageState = await webPageState(scene.host, scene.storeFile);
		expect(JSON.stringify(pageState)).not.toContain(secret);
		expect(await scene.row()).toMatchObject({ status: "provider failed", reading: { state: "not read", provider: "key refused" } });

		const attention = waitingWorkReport(scene.storeFile).attention;
		expect(JSON.stringify(attention)).not.toContain(secret);
	});
});
