import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { type ConversationId, createRegistry, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { fakeEnv, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context } from "../test_support/transcript_reader.ts";
import { restartTeamLeadTool } from "./restart_team_lead_tool.ts";

// The order of the stored team lead records around a host start and a team lead start. Real Durable and the real RPC route.
const host = vi.hoisted(() => ({ diesAtWrite: false }));
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	const openProcess: typeof fakeOpenProcess = async (connection, options) => {
		const process = await fakeOpenProcess(connection, options);
		const write = process.write;
		process.write = (data) => {
			if (host.diesAtWrite) throw new Error("the host died");
			write(data);
		};
		return process;
	};
	return { ...actual, openProcess };
});

beforeEach(() => {
	resetOpened();
	host.diesAtWrite = false;
});

const TIMEOUT = 90_000;
const storeFile = () => join(mkdtempSync(join(tmpdir(), "record-order-")), "store.sqlite");

async function rpcRoute() {
	const create = await loadCreateRpcTeamLeadRoute();
	return create({ env: fakeEnv("/work/box").env, sessionDir: "/tmp/priority-dev", leafId: async () => "m4" } as Parameters<typeof create>[0]) as unknown as TeamLeadRoute;
}

/** An orchestrator that calls `restart_team_lead` for each input "RESTART <childId>". */
function restartModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const router: FauxResponseFactory = async ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user" && text.startsWith("RESTART ")) return fauxAssistantMessage(fauxToolCall("restart_team_lead", { childId: text.slice(8) }), { stopReason: "toolUse" });
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 20 }, () => router));
	return models;
}

async function startRun(store: string, route: TeamLeadRoute) {
	const startOversightHost = await loadStartOversightHost();
	const run = await startOversightHost({
		storeFile: store,
		model: SCRIPTED_MODEL,
		models: restartModel(),
		route,
		ports: fakeProcessPort({}).port,
		notifier: (await fakeNotifier(store)).notifier,
	} as Parameters<typeof startOversightHost>[0]);
	let closed = false;
	const close = async () => {
		if (!closed) await run.harness.close(context);
		closed = true;
	};
	onTestFinished(close);
	const full = run as typeof run & { steering: { state(): { teamLeads: string[] } } };
	return { host: full, close };
}

describe("the stored record of a team lead", () => {
	it("is loaded before a turn that the store holds runs again", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const first = await startRun(store, await rpcRoute());
		const { childId } = await first.host.startTeamLead("Fix the reader");
		const orchestratorId = Number(first.host.orchestratorId) as ConversationId;
		await first.close();
		// An input that the store holds and no host ran yet.
		const storage = await openNodeSqliteStorage(store);
		const harness = await Harness.open(storage, { models: createModels(), registry: createRegistry() }, BACKGROUND_CONTEXT);
		const root = (await harness.conversation(orchestratorId, BACKGROUND_CONTEXT))!;
		await root.submit({ type: "input", content: `RESTART ${childId}`, requestId: "open", whenBusy: "followUp" }, BACKGROUND_CONTEXT);
		await harness.close(BACKGROUND_CONTEXT);

		const route = await rpcRoute();
		// A slow adopt, so that a turn which starts before the load ends sees no team lead.
		const adopt = route.adopt!;
		const second = await startRun(store, { ...route, adopt: async (record) => (await new Promise((resolve) => setTimeout(resolve, 500)), adopt(record)) });
		const result = await vi.waitFor(async () => {
			const view = await (await second.host.harness.conversation(orchestratorId, context))!.context(context);
			const found = view.messages.find((message) => message.role === "toolResult");
			expect(found).toBeDefined();
			return found!;
		}, 10_000);
		expect(messageText(result)).toContain("started again");
	});

	it("is saved before the task is sent, so a host that dies there keeps the team lead", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const first = await startRun(store, await rpcRoute());
		host.diesAtWrite = true;
		await expect(first.host.startTeamLead("Fix the reader")).rejects.toThrow("the host died");
		await first.close();

		const second = await startRun(store, await rpcRoute());
		expect(second.host.steering.state().teamLeads).toHaveLength(1);
	});
});

describe("two restart_team_lead calls at the same time", () => {
	it("start one process", { timeout: TIMEOUT }, async () => {
		const route = await rpcRoute();
		const { childId } = await route.start("Fix the reader");
		opened.calls[0]!.process.exit(1);
		await opened.calls[0]!.process.exited;
		await vi.waitFor(() => expect(route.running!(childId)).toBe(false));
		const tool = restartTeamLeadTool({ route, known: () => true });
		const call = () => tool.execute({ childId }, undefined as never, BACKGROUND_CONTEXT);
		await Promise.all([call(), call()]);
		expect(opened.calls).toHaveLength(2);
	});
});
