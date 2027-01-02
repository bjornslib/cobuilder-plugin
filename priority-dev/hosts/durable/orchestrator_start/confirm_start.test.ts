import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message, Tool } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { type ConversationId, type Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createBoard, readSavedThreads } from "@howaboua/pi-durable-board";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { ENGINEER_ENTRY, isEngineerEntry } from "../engineer_channels/engineer_input.ts";
import { WEB_ANSWER_INTRO } from "../engineer_channels/web_channel.ts";
import { serveWebPage, type WebGateway } from "../engineer_channels/web_gateway.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { keepAwake } from "../keep_awake/keep_awake.ts";
import { ORCHESTRATOR_RECORD_KIND, type OrchestratorRecord, OrchestratorRecords, openOrchestrators } from "../orchestrator_registry/orchestrator_records.ts";
import { engineerGrant, missingGrant } from "../secret_sharing/engineer_grant.ts";
import { createRedactor } from "../secret_sharing/secret_redaction.ts";
import { type OversightHost, type OversightHostOptions, startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { StartCards } from "./start_card.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { FakeDocument, type FakeElement } from "../test_support/fake_page_document.ts";
import { DEFAULT_TEST_LIMITS, HOUR, MINUTE, testClock } from "../test_support/keep_awake_scene.ts";
import { fakeRoute } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { idsOf } from "../test_support/web_channel_modules.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";

// Slice 2 of chief-orchestrator/C1: "A confirmed start card starts a co-orchestrator".

const START_CARD_SPECIFIER = "./start_card.ts";
const CONFIRM_START_SPECIFIER = "./confirm_start.ts";
const START_CARDS_KIND = "priority.start_cards";
const AGENTS_DIR = join(import.meta.dirname, "..", "..", "..", "agents");
const JUDGEMENT_DIR = join(import.meta.dirname, "..", "orchestrator_judgement");
const PAGE_DIR = join(import.meta.dirname, "..", "engineer_channels", "web_page");
const TOKEN = "start-card-token-9f1a2b";
const TIMEOUT = 60_000;

type StartCard = {
	version: 1;
	cardId: string;
	name: string;
	goal: string;
	number: number;
	repo?: string;
	secrets: string[];
	orchestratorModel: string;
	teamLeadModel: string;
};

type StartCardModule = {
	cardHash(card: StartCard): string;
	startMessage(card: StartCard, intro: string): string;
};

type ConfirmOutcome = "started" | "already" | "rejected" | "stale" | "full" | "unknown";
type ConfirmStartModule = {
	confirmStartCard(
		host: OversightHost,
		o: { cardId: string; hash: string; decision: "confirm" | "reject" },
	): Promise<ConfirmOutcome>;
};

async function loadStartCardModule(): Promise<StartCardModule> {
	const mod = (await import(/* @vite-ignore */ START_CARD_SPECIFIER).catch(() => null)) as Partial<StartCardModule> | null;
	expect(mod, "orchestrator_start/start_card.ts must exist").not.toBeNull();
	expect(typeof mod!.cardHash, "start_card.ts must export cardHash").toBe("function");
	expect(typeof mod!.startMessage, "start_card.ts must export startMessage").toBe("function");
	return mod as StartCardModule;
}

async function loadConfirmStartModule(): Promise<ConfirmStartModule> {
	const mod = (await import(/* @vite-ignore */ CONFIRM_START_SPECIFIER).catch(() => null)) as Partial<ConfirmStartModule> | null;
	expect(mod, "orchestrator_start/confirm_start.ts must exist").not.toBeNull();
	expect(typeof mod!.confirmStartCard, "confirm_start.ts must export confirmStartCard").toBe("function");
	return mod as ConfirmStartModule;
}

type CapturedRequest = {
	model: string;
	instructions: string;
	tools: Tool[];
	messages: Message[];
};

function inEffect(messages: Message[]): { instructions: string; tools: Tool[] } {
	let instructions = "";
	const tools = new Map<string, Tool>();
	for (const message of messages) {
		if (message.role !== "system") continue;
		const section = message.sections?.instructions;
		if (section !== undefined) instructions = section ?? "";
		for (const { name } of message.toolsRemoved ?? []) tools.delete(name);
		for (const tool of message.toolsAdded ?? []) tools.set(tool.name, tool);
	}
	return { instructions: instructions.replace(/^<instructions>\n/, "").replace(/\n<\/instructions>$/, ""), tools: [...tools.values()] };
}

function scriptedToolModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }, { id: "co-scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const requests: CapturedRequest[] = [];
	let holdPredicate: ((messages: Message[]) => boolean) | undefined;
	let gate = Promise.resolve();
	let release = () => {};
	let toolResponder: ((messages: Message[]) => { name: string; args: Record<string, unknown> }[] | undefined) | undefined;

	const router: FauxResponseFactory = async ({ messages }, _options, _state, requestedModel) => {
		const effect = inEffect(messages);
		requests.push({ model: `${requestedModel.provider}/${requestedModel.id}`, ...effect, messages });
		if (holdPredicate?.(messages)) await gate;
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user") {
			const planned = toolResponder?.(messages);
			if (planned !== undefined) {
				return fauxAssistantMessage(
					planned.map((call) => fauxToolCall(call.name, call.args)),
					{ stopReason: "toolUse" },
				);
			}
		}
		if (last?.role === "user" && text.startsWith("CALL ")) {
			const calls = JSON.parse(text.slice(5)) as { name: string; args: Record<string, unknown> }[];
			return fauxAssistantMessage(
				calls.map((call) => fauxToolCall(call.name, call.args)),
				{ stopReason: "toolUse" },
			);
		}
		return fauxAssistantMessage(fauxText(`Heard: ${text.slice(0, 60)}`));
	};
	faux.setResponses(Array.from({ length: 200 }, () => router));
	return {
		models,
		requests,
		respondWith(fn: (messages: Message[]) => { name: string; args: Record<string, unknown> }[] | undefined) {
			toolResponder = fn;
		},
		holdMatching(predicate: (messages: Message[]) => boolean) {
			holdPredicate = predicate;
			const held = Promise.withResolvers<void>();
			gate = held.promise;
			release = held.resolve;
		},
		release() {
			holdPredicate = undefined;
			release();
		},
	};
}

let dir: string;
let storeFile: string;
const openHarnesses: Harness[] = [];
const openGateways: WebGateway[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "orchestrator-confirm-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const gateway of openGateways.splice(0)) await gateway.close();
	for (const harness of openHarnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openHost(opts: {
	configFile?: string;
	modelCheck?: (field: "orchestrator" | "teamLead" | "subAgent", model: string) => Promise<string | null>;
	ports?: ProcessPort;
	secrets?: OversightHostOptions["secrets"];
} = {}) {
	const model = scriptedToolModel();
	const { port } = fakeProcessPort({}, {});
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: model.models,
		route: fakeRoute().route,
		ports: opts.ports ?? port,
		notifier: notifications.notifier,
		...(opts.configFile === undefined ? {} : { configFile: opts.configFile }),
		...(opts.modelCheck === undefined ? {} : { modelCheck: opts.modelCheck }),
		...(opts.secrets === undefined ? {} : { secrets: opts.secrets }),
	});
	openHarnesses.push(host.harness);
	return { host, model, notifications };
}

async function callOn(harness: Harness, conversationId: string, calls: { name: string; args: Record<string, unknown> }[]) {
	const conv = (await harness.conversation(Number(conversationId) as ConversationId, context))!;
	const before = (await conv.context(context)).messages.filter((m) => m.role === "toolResult").length;
	const sub = await conv.submit({ type: "input", content: `CALL ${JSON.stringify(calls)}`, requestId: `call-${Date.now()}-${Math.random()}`, whenBusy: "followUp" }, context);
	await sub.wait(context);
	const results = (await conv.context(context)).messages.filter((m) => m.role === "toolResult").slice(before);
	return results.map((m) => ({
		toolName: (m as { toolName: string }).toolName,
		isError: (m as { isError?: boolean }).isError === true,
		text: messageText(m),
		details: ((m as { details?: Record<string, unknown> }).details ?? {}) as Record<string, unknown>,
	}));
}

async function submitPlain(harness: Harness, conversationId: string, content: string) {
	const conv = (await harness.conversation(Number(conversationId) as ConversationId, context))!;
	const sub = await conv.submit({ type: "input", content, requestId: `plain-${Date.now()}-${Math.random()}`, whenBusy: "followUp" }, context);
	await sub.wait(context);
}

function readStoredCards(file: string): StartCard[] {
	const docs = liveValues(file, [START_CARDS_KIND]).get(START_CARDS_KIND) ?? [];
	const out: StartCard[] = [];
	for (const doc of docs) {
		if (doc && typeof doc === "object" && "cards" in doc && doc.cards && typeof doc.cards === "object") {
			out.push(...(Object.values(doc.cards as Record<string, StartCard>)));
		} else if (doc && typeof doc === "object" && "cardId" in doc) {
			out.push(doc as StartCard);
		}
	}
	return out;
}

function readStoredOrchestrators(file: string): OrchestratorRecord[] {
	const docs = liveValues(file, [ORCHESTRATOR_RECORD_KIND]).get(ORCHESTRATOR_RECORD_KIND) ?? [];
	const out: OrchestratorRecord[] = [];
	for (const doc of docs) {
		if (doc && typeof doc === "object" && "orchestrators" in doc && doc.orchestrators && typeof doc.orchestrators === "object") {
			out.push(...Object.values(doc.orchestrators as Record<string, OrchestratorRecord>));
		}
	}
	return out;
}

describe("propose_orchestrator tool on chief and co-orchestrator", { timeout: TIMEOUT }, () => {
	it("chief has propose_orchestrator, creates sequential open StartCards with hashes, and refuses invalid proposals", async () => {
		const { cardHash } = await loadStartCardModule();
		const { host, model } = await openHost({
			modelCheck: async (field, candidate) => (field === "teamLead" && candidate === "bad/lead" ? "Bad team lead model" : null),
		});

		const first = await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "worker-one", goal: "Fix the parser bug", repo: "acme/app", secrets: ["NPM_TOKEN"] } },
		]);
		expect(model.requests[0]?.tools.map((t) => t.name)).toContain("propose_orchestrator");
		expect(first[0]?.isError, first[0]?.text).toBe(false);

		const second = await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "worker-two", goal: "Fix the lexer bug" } },
		]);
		expect(second[0]?.isError, second[0]?.text).toBe(false);

		const state = await webPageState(host, storeFile) as { startCards?: Array<StartCard & { hash: string }> };
		expect(state.startCards).toHaveLength(2);
		const [c1, c2] = state.startCards!;
		expect(c1?.number).toBe(1);
		expect(c2?.number).toBe(2);
		expect(c1?.cardId).not.toBe(c2?.cardId);
		expect(c1?.hash).toBe(cardHash({
			version: 1,
			cardId: c1!.cardId,
			name: c1!.name,
			goal: c1!.goal,
			number: c1!.number,
			...(c1!.repo === undefined ? {} : { repo: c1!.repo }),
			secrets: c1!.secrets,
			orchestratorModel: c1!.orchestratorModel,
			teamLeadModel: c1!.teamLeadModel,
		}));
		expect(c1?.orchestratorModel.length).toBeGreaterThan(0);
		expect(c1?.teamLeadModel.length).toBeGreaterThan(0);

		const badProposals = await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "chief", goal: "Bad reserved name" } },
			{ name: "propose_orchestrator", args: { name: "worker-one", goal: "Duplicate name" } },
			{ name: "propose_orchestrator", args: { name: "worker-three", goal: "Leak secret:FOO" } },
			{ name: "propose_orchestrator", args: { name: "worker-four", goal: "Run\nCheck: true", teamLeadModel: "bad/lead" } },
		]);
		for (const res of badProposals) {
			expect(res.isError, `expected tool refusal for ${res.text}`).toBe(true);
		}
		const after = await webPageState(host, storeFile) as { startCards?: unknown[] };
		expect(after.startCards).toHaveLength(2);
	});

	it("co-orchestrator does NOT have propose_orchestrator", async () => {
		const { confirmStartCard } = await loadConfirmStartModule();
		const { host, model } = await openHost();
		await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "co-alpha", goal: "Investigate test flake", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
		]);
		const state = await webPageState(host, storeFile) as { startCards?: Array<StartCard & { hash: string }> };
		const card = state.startCards![0]!;
		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");

		const co = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "co-alpha");
		expect(co).toBeDefined();
		await waitUntil(() => textsOf(host.harness, co!.id, "assistant"), (texts) => texts.length > 0);
		const coReq = model.requests.find((req) => req.messages.some((m) => messageText(m).includes("Goal: Investigate test flake")));
		expect(coReq).toBeDefined();
		expect(coReq!.tools.map((t) => t.name)).not.toContain("propose_orchestrator");
	});
});

describe("confirmStartCard outcomes and persistence", { timeout: TIMEOUT }, () => {
	it("starts co-orchestrator once with OrchestratorRecord, closed card, ENGINEER_ENTRY start message, and handles already/stale/rejected/full/unknown", async () => {
		const { startMessage } = await loadStartCardModule();
		const { confirmStartCard } = await loadConfirmStartModule();
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, `version: 1\nmodels:\n  orchestrator: ${SCRIPTED_MODEL}\n  team_lead: ${SCRIPTED_MODEL}\n`);
		const { host } = await openHost({ configFile });

		await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "alpha", goal: "Fix the broken build", repo: "acme/app", secrets: ["NPM_TOKEN"] } },
			{ name: "propose_orchestrator", args: { name: "beta", goal: "Audit dependency tree" } },
			{ name: "propose_orchestrator", args: { name: "gamma", goal: "Check release notes" } },
		]);
		const state = await webPageState(host, storeFile) as { startCards?: Array<StartCard & { hash: string }> };
		expect(state.startCards).toHaveLength(3);
		const [cardA, cardB, cardC] = state.startCards!;

		// Unknown cardId
		expect(await confirmStartCard(host, { cardId: "no-such-card", hash: "0".repeat(64), decision: "confirm" })).toBe("unknown");

		// Wrong hash -> stale
		expect(await confirmStartCard(host, { cardId: cardA!.cardId, hash: "0".repeat(64), decision: "confirm" })).toBe("stale");
		expect(await openOrchestrators(host.harness, host.orchestratorId)).toHaveLength(1);

		// Matching hash + confirm -> started
		expect(await confirmStartCard(host, { cardId: cardA!.cardId, hash: cardA!.hash, decision: "confirm" })).toBe("started");
		const orchs = await openOrchestrators(host.harness, host.orchestratorId);
		expect(orchs.map((o) => o.name)).toEqual(["chief", "alpha"]);
		const alphaId = orchs.find((o) => o.name === "alpha")!.id;

		// Persisted OrchestratorRecord & closed StartCard
		const records = readStoredOrchestrators(storeFile);
		const alphaRec = records.find((r) => r.orchestratorId === alphaId);
		expect(alphaRec).toMatchObject({
			orchestratorId: alphaId,
			name: "alpha",
			goal: "Fix the broken build",
			grant: { repo: "acme/app", secrets: ["NPM_TOKEN"] },
			startedBy: { kind: "card", cardId: cardA!.cardId },
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		expect(alphaRec?.closedAs).toBeUndefined();

		const afterConfirmState = await webPageState(host, storeFile) as { startCards?: Array<{ cardId: string }> };
		expect(afterConfirmState.startCards?.some((c) => c.cardId === cardA!.cardId)).toBe(false);
		const storedCards = readStoredCards(storeFile);
		const storedA = storedCards.find((c) => c.cardId === cardA!.cardId);
		expect(storedA).toBeDefined();
		expect("token" in storedA!).toBe(false);

		// Admitted start message with requestId start:<cardId> and ENGINEER_ENTRY
		await waitUntil(() => textsOf(host.harness, alphaId, "user"), (texts) => texts.length > 0);
		const alphaConv = (await host.harness.conversation(Number(alphaId) as ConversationId, context))!;
		const { items: entries } = await alphaConv.entries({}, 100, undefined, context);
		const startEntry = entries.find((e) => isEngineerEntry(e));
		expect(startEntry, "expected ENGINEER_ENTRY start entry").toBeDefined();
		expect(isEngineerEntry(startEntry!)).toBe(true);
		const expectedMsg = startMessage(cardA!, WEB_ANSWER_INTRO);
		const userTexts = await textsOf(host.harness, alphaId, "user");
		expect(userTexts).toContain(expectedMsg);
		// Re-submitting the same requestId start:<cardId> is idempotent and admits no duplicate entry
		await alphaConv.submit({ type: "input", content: "duplicate", requestId: `start:${cardA!.cardId}`, whenBusy: "followUp" }, context);
		expect(await textsOf(host.harness, alphaId, "user")).toEqual(userTexts);

		// Second confirm on same card -> already, starts nothing
		expect(await confirmStartCard(host, { cardId: cardA!.cardId, hash: cardA!.hash, decision: "confirm" })).toBe("already");
		expect(await openOrchestrators(host.harness, host.orchestratorId)).toHaveLength(2);

		// Reject cardB -> rejected, starts nothing, later confirm -> already
		expect(await confirmStartCard(host, { cardId: cardB!.cardId, hash: cardB!.hash, decision: "reject" })).toBe("rejected");
		expect(await openOrchestrators(host.harness, host.orchestratorId)).toHaveLength(2);
		expect(await confirmStartCard(host, { cardId: cardB!.cardId, hash: cardB!.hash, decision: "confirm" })).toBe("already");

		// Cap check PRIORITY_MAX_ORCHESTRATORS = "1" -> full
		const prevCap = process.env.PRIORITY_MAX_ORCHESTRATORS;
		process.env.PRIORITY_MAX_ORCHESTRATORS = "1";
		try {
			expect(await confirmStartCard(host, { cardId: cardC!.cardId, hash: cardC!.hash, decision: "confirm" })).toBe("full");
			expect(await openOrchestrators(host.harness, host.orchestratorId)).toHaveLength(2);
		} finally {
			if (prevCap === undefined) delete process.env.PRIORITY_MAX_ORCHESTRATORS;
			else process.env.PRIORITY_MAX_ORCHESTRATORS = prevCap;
		}
	});
});

describe("role prompts for chief and co-orchestrator", { timeout: TIMEOUT }, () => {
	const linesOf = (text: string) =>
		text
			.split("\n")
			.map((l) => l.trim())
			.filter((l) => l !== "" && !/^(<!--.*-->|\{\{.*\}\})$/.test(l));

	it("chief uses orchestrator.md + chief_part.md, co-orchestrator uses orchestrator.md + co_orchestrator_part.md", async () => {
		const { confirmStartCard } = await loadConfirmStartModule();
		const chiefPartPath = join(AGENTS_DIR, "chief_part.md");
		const coPartPath = join(AGENTS_DIR, "co_orchestrator_part.md");
		expect(existsSync(chiefPartPath), "priority-dev/agents/chief_part.md must exist").toBe(true);
		expect(existsSync(coPartPath), "priority-dev/agents/co_orchestrator_part.md must exist").toBe(true);

		const orchestratorMd = readFileSync(join(AGENTS_DIR, "orchestrator.md"), "utf8");
		expect(orchestratorMd).not.toContain("the one agent that the engineer talks to");

		const chiefPart = readFileSync(chiefPartPath, "utf8");
		const coPart = readFileSync(coPartPath, "utf8");
		const replyRules = readFileSync(join(JUDGEMENT_DIR, "orchestrator_instructions.md"), "utf8");

		const { host, model } = await openHost();
		await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "co-prompt", goal: "Prompt check goal", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
		]);
		const state = await webPageState(host, storeFile) as { startCards?: Array<StartCard & { hash: string }> };
		const card = state.startCards![0]!;
		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");

		const co = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "co-prompt")!;
		await waitUntil(() => textsOf(host.harness, co.id, "assistant"), (texts) => texts.length > 0);

		const chiefReq = model.requests[0]!;
		const coReq = model.requests.find((r) => r.messages.some((m) => messageText(m).includes("Goal: Prompt check goal")))!;
		expect(chiefReq).toBeDefined();
		expect(coReq).toBeDefined();

		const chiefLines = linesOf(chiefReq.instructions);
		const coLines = linesOf(coReq.instructions);
		const sharedLines = [...linesOf(orchestratorMd), ...linesOf(replyRules)];
		const chiefPartLines = linesOf(chiefPart);
		const coPartLines = linesOf(coPart);

		expect(sharedLines.filter((l) => !chiefLines.includes(l)), "chief instructions missing shared lines").toEqual([]);
		expect(chiefPartLines.filter((l) => !chiefLines.includes(l)), "chief instructions missing chief_part.md lines").toEqual([]);
		expect(sharedLines.filter((l) => !coLines.includes(l)), "co-orchestrator instructions missing shared lines").toEqual([]);
		expect(coPartLines.filter((l) => !coLines.includes(l)), "co-orchestrator instructions missing co_orchestrator_part.md lines").toEqual([]);

		const chiefOnly = chiefPartLines.filter((l) => !coPartLines.includes(l) && !sharedLines.includes(l));
		const coOnly = coPartLines.filter((l) => !chiefPartLines.includes(l) && !sharedLines.includes(l));
		expect(chiefOnly.length).toBeGreaterThan(0);
		expect(coOnly.length).toBeGreaterThan(0);
		expect(chiefLines.filter((l) => coOnly.includes(l))).toEqual([]);
		expect(coLines.filter((l) => chiefOnly.includes(l))).toEqual([]);
	});
});

describe("read-only board guard on co-orchestrator across host restart", { timeout: TIMEOUT }, () => {
	it("refuses board writes from co-orchestrator before and after closing and reopening the host on the same store", async () => {
		const { confirmStartCard } = await loadConfirmStartModule();
		const { host } = await openHost();
		const { threadId } = await host.harness.commit(
			(tx) => createBoard().ensureThread(tx, { conversationId: Number(host.orchestratorId) as ConversationId, key: "seed", channel: "findings", text: "Seed post" }),
			context,
		);

		await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "board-guard-co", goal: "Check board permissions", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
		]);
		const state = await webPageState(host, storeFile) as { startCards?: Array<StartCard & { hash: string }> };
		const card = state.startCards![0]!;
		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");

		const coId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "board-guard-co")!.id;
		await waitUntil(() => textsOf(host.harness, coId, "assistant"), (texts) => texts.length > 0);

		const readRes = await callOn(host.harness, coId, [{ name: "board", args: { action: "list_threads", channel_name: "findings" } }]);
		expect(readRes[0]?.isError, readRes[0]?.text).toBe(false);

		const writeRes = await callOn(host.harness, coId, [
			{ name: "board", args: { action: "post", channel_name: "findings", text: "Direct write attempt" } },
			{ name: "board", args: { action: "reply", thread_id: threadId, text: "Direct reply attempt" } },
			{ name: "board", args: { action: "create_channel", channel_name: "rogue" } },
		]);
		for (const res of writeRes) {
			expect(res.isError, `expected board write refusal: ${res.text}`).toBe(true);
			expect(res.text).toContain("board_post");
		}

		// Close host and reopen on the same store
		await host.harness.close(context);
		openHarnesses.pop();

		const { host: reopened } = await openHost();
		const afterRestartWrite = await callOn(reopened.harness, coId, [
			{ name: "board", args: { action: "post", channel_name: "findings", text: "Post-restart write attempt" } },
		]);
		expect(afterRestartWrite[0]?.isError, afterRestartWrite[0]?.text).toBe(true);
		expect(afterRestartWrite[0]?.text).toContain("board_post");

		const storage = await openNodeSqliteStorage(storeFile);
		try {
			const saved = await readSavedThreads(storage, Number(reopened.orchestratorId) as ConversationId, context);
			expect(JSON.stringify(saved)).not.toContain("Direct write attempt");
			expect(JSON.stringify(saved)).not.toContain("Post-restart write attempt");
		} finally {
			await storage.close(context);
		}
	});
});

describe("keep_awake across chief, co-orchestrator, and unconfirmed start cards", { timeout: TIMEOUT }, () => {
	it("stays awake when a co-orchestrator is busy, and does NOT stay awake for an unconfirmed start card alone", async () => {
		const { confirmStartCard } = await loadConfirmStartModule();
		const clock = testClock();
		const beatFile = join(dir, "beat");
		const { host, model } = await openHost();

		let runTick: (() => Promise<void>) | undefined;
		const keeper = await keepAwake({
			host,
			route: fakeRoute().route,
			beatFile,
			limits: DEFAULT_TEST_LIMITS,
			now: clock.now,
			every: (_ms, run) => {
				runTick = run;
				return () => {};
			},
		});
		const tick = async () => {
			await rm(beatFile, { force: true });
			await runTick!();
			return existsSync(beatFile);
		};

		try {
			// Propose a start card; let chief become idle; advance past afterWorkMs.
			await callOn(host.harness, host.orchestratorId, [
				{ name: "propose_orchestrator", args: { name: "sleep-worker", goal: "Long background task", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
			]);
			await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle);
			clock.advance(2 * HOUR + MINUTE);
			expect(await tick(), "unconfirmed start card alone must not keep studio awake").toBe(false);

			// Confirm the card while holding the co-orchestrator's turn so only co-orchestrator is busy.
			const state = await webPageState(host, storeFile) as { startCards?: Array<StartCard & { hash: string }> };
			const card = state.startCards![0]!;
			model.holdMatching((msgs) => msgs.some((m) => messageText(m).includes("Long background task")));
			expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");

			const coId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "sleep-worker")!.id;
			await waitUntil(() => isIdle(host.harness, coId), (idle) => !idle);
			expect(await tick(), "busy co-orchestrator must keep studio awake").toBe(true);

			clock.advance(10 * HOUR);
			expect(await tick(), "busy co-orchestrator stays awake across long turn").toBe(true);

			// Release co-orchestrator turn, wait for idle, then advance past afterWorkMs.
			model.release();
			await waitUntil(() => isIdle(host.harness, coId), (idle) => idle);
			clock.advance(2 * HOUR + MINUTE);
			expect(await tick(), "idle co-orchestrator stops keeping studio awake after 2h").toBe(false);
		} finally {
			model.release();
			keeper.close();
		}
	});
});

describe("webPageState, POST /api/start-card, and safe DOM rendering", { timeout: TIMEOUT }, () => {
	const GLOBALS = ["document", "location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"] as const;
	const holder = globalThis as Record<string, unknown>;
	const savedGlobals = new Map<string, PropertyDescriptor | undefined>();

	function stubGlobal(name: (typeof GLOBALS)[number], value: unknown): void {
		if (!savedGlobals.has(name)) savedGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
		Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
	}

	afterEach(() => {
		vi.useRealTimers();
		vi.resetModules();
		for (const [name, desc] of savedGlobals) {
			if (desc === undefined) delete holder[name];
			else Object.defineProperty(globalThis, name, desc);
		}
		savedGlobals.clear();
	});

	it("exposes open start cards with derived GITHUB_PERSONAL_ACCESS_TOKEN, handles POST /api/start-card, and safely renders co-orchestrator name & goal on the page", async () => {
		const { host } = await openHost();
		const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0 });
		openGateways.push(gateway);
		const base = `http://127.0.0.1:${gateway.port}`;
		const xssGoal = 'Fix <img src=x onerror=alert(1)> bug';

		await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "xss-worker", goal: xssGoal, repo: "acme/app", secrets: ["NPM_TOKEN"], orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
			{ name: "propose_orchestrator", args: { name: "plain-worker", goal: "No repo job", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
		]);

		const state = (await webPageState(host, storeFile)) as {
			orchestrators?: Array<{ id: string; name: string; goal?: string }>;
			startCards?: Array<StartCard & { hash: string }>;
		};
		expect(state.startCards).toHaveLength(2);
		const repoCard = state.startCards!.find((c) => c.name === "xss-worker")!;
		const plainCard = state.startCards!.find((c) => c.name === "plain-worker")!;
		expect(JSON.stringify(repoCard)).toContain("GITHUB_PERSONAL_ACCESS_TOKEN");
		expect(JSON.stringify(plainCard)).not.toContain("GITHUB_PERSONAL_ACCESS_TOKEN");

		// Unauthorized and bad payloads
		expect((await fetch(`${base}/api/start-card`, { method: "POST", body: JSON.stringify({ cardId: plainCard.cardId, hash: plainCard.hash, decision: "confirm" }) })).status).toBe(401);
		expect(
			(
				await fetch(`${base}/api/start-card`, {
					method: "POST",
					headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
					body: JSON.stringify({ cardId: plainCard.cardId, hash: plainCard.hash, decision: "invalid" }),
				})
			).status,
		).toBe(400);

		// Reject plain-worker via HTTP route
		const rejectRes = await fetch(`${base}/api/start-card`, {
			method: "POST",
			headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
			body: JSON.stringify({ cardId: plainCard.cardId, hash: plainCard.hash, decision: "reject" }),
		});
		expect(rejectRes.status).toBe(200);
		expect((await rejectRes.json()) as { outcome: string }).toMatchObject({ outcome: "rejected" });

		// Mount real page_view.js against FakeDocument + real gateway
		vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
		const allIds = [...idsOf(readFileSync(join(PAGE_DIR, "index.html"), "utf8"))];
		const doc = new FakeDocument(allIds);
		(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
		const storage = () => {
			const map = new Map<string, string>();
			return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
		};
		const realFetch = globalThis.fetch;
		stubGlobal("document", doc);
		stubGlobal("location", { hash: "", pathname: "/", reload() {} });
		stubGlobal("history", { replaceState: () => {} });
		stubGlobal("sessionStorage", storage());
		(globalThis.sessionStorage as ReturnType<typeof storage>).setItem("priority.pageToken", TOKEN);
		stubGlobal("localStorage", storage());
		stubGlobal("addEventListener", () => {});
		stubGlobal("window", { addEventListener: () => {} });
		stubGlobal("fetch", (input: string, init?: RequestInit) => realFetch(input.startsWith("/") ? `${base}${input}` : input, init));

		const flush = async () => {
			for (let r = 0; r < 4; r++) {
				for (let t = 0; t < 10; t++) await Promise.resolve();
				const { promise, resolve } = Promise.withResolvers<void>();
				setImmediate(resolve);
				await promise;
			}
		};

		vi.resetModules();
		await import("../engineer_channels/web_page/page_view.js");
		await flush();

		const itemsEl = doc.getElementById("items") as FakeElement;
		expect(itemsEl.textContent).toContain("xss-worker");
		expect(itemsEl.textContent).toContain(xssGoal);
		expect(itemsEl.textContent).toContain("GITHUB_PERSONAL_ACCESS_TOKEN");

		const confirmBtn = itemsEl.querySelectorAll("button").find(
			(btn) => btn.dataset.press === "confirm" || btn.textContent.toLowerCase().includes("confirm"),
		);
		expect(confirmBtn, "start card must render a Confirm button").toBeDefined();
		confirmBtn!.click();
		await flush();

		// Second confirm via HTTP route must return "already" and start nothing
		const secondRes = await realFetch(`${base}/api/start-card`, {
			method: "POST",
			headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
			body: JSON.stringify({ cardId: repoCard.cardId, hash: repoCard.hash, decision: "confirm" }),
		});
		expect([200, 409]).toContain(secondRes.status);
		expect((await secondRes.json()) as { outcome: string }).toMatchObject({ outcome: "already" });
		expect(await openOrchestrators(host.harness, host.orchestratorId)).toHaveLength(2);

		// State and DOM list the confirmed co-orchestrator with its name and goal safely via textContent
		const afterConfirm = (await webPageState(host, storeFile)) as {
			orchestrators?: Array<{ id: string; name: string; goal?: string }>;
			startCards?: unknown[];
		};
		expect(afterConfirm.startCards).toEqual([]);
		expect(afterConfirm.orchestrators?.some((o) => o.name === "xss-worker" && o.goal === xssGoal)).toBe(true);
		expect(doc.body.textContent).toContain("xss-worker");
		expect(doc.body.textContent).toContain(xssGoal);
	});
});

// Attempt 2 RED tests for Slice 2.

describe("Attempt 2: crash recovery, cap/unlimited/custom model, grant isolation, and restart board guard", { timeout: TIMEOUT }, () => {
	it("recovers a missing start:<cardId> message once when host restarts between createConversation and admitHostInput", async () => {
		const { startMessage } = await loadStartCardModule();
		const { host } = await openHost();
		await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "crash-co", goal: "Recover my start message", repo: "acme/app", secrets: ["NPM_TOKEN"], orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
		]);
		const state = await webPageState(host, storeFile) as { startCards?: Array<StartCard & { hash: string }> };
		const card = state.startCards![0]!;

		// Simulate crash right after co-orchestrator conversation creation + commitStart, before admitHostInput.
		const coId = await host.coOrchestrator!.create({
			model: card.orchestratorModel,
			init: async (tx, conversationId) => {
				const cardsDoc = await tx.doc(StartCards);
				cardsDoc.cards[card.cardId]!.state = "started";
				cardsDoc.cards[card.cardId]!.closedAt = host.steering.now();
				const newId = String(conversationId);
				(await tx.doc(OrchestratorRecords)).orchestrators[newId] = {
					orchestratorId: newId,
					name: card.name,
					goal: card.goal,
					grant: { ...(card.repo === undefined ? {} : { repo: card.repo }), secrets: [...card.secrets] },
					startedBy: { kind: "card", cardId: card.cardId },
					orchestratorModel: card.orchestratorModel,
					teamLeadModel: card.teamLeadModel,
					startedAt: host.steering.now(),
				};
			},
		});
		expect(await textsOf(host.harness, coId, "user")).toEqual([]);

		await host.harness.close(context);
		openHarnesses.pop();

		const { host: reopened } = await openHost();
		const expectedMsg = startMessage(card, WEB_ANSWER_INTRO);
		const userTexts = await waitUntil(
			() => textsOf(reopened.harness, coId, "user"),
			(texts) => texts.includes(expectedMsg),
			1_500,
		);
		expect(userTexts).toContain(expectedMsg);
		expect(userTexts.filter((t) => t === expectedMsg)).toHaveLength(1);

		const coConv = (await reopened.harness.conversation(Number(coId) as ConversationId, context))!;
		const { items: entries } = await coConv.entries({}, 100, undefined, context);
		expect(entries.some((e) => isEngineerEntry(e)), "recovered start entry must have ENGINEER_ENTRY").toBe(true);

		// Idempotent start:<cardId>
		await coConv.submit({ type: "input", content: "duplicate", requestId: `start:${card.cardId}`, whenBusy: "followUp" }, context);
		expect(await textsOf(reopened.harness, coId, "user")).toEqual(userTexts);

		// Reopening a second time must not admit a duplicate start message or extra conversation, and re-confirm returns "already".
		await reopened.harness.close(context);
		openHarnesses.pop();
		const { host: reopenedAgain } = await openHost();
		expect(await textsOf(reopenedAgain.harness, coId, "user")).toEqual(userTexts);
		const { confirmStartCard } = await loadConfirmStartModule();
		expect(await confirmStartCard(reopenedAgain, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("already");
		expect(await openOrchestrators(reopenedAgain.harness, reopenedAgain.orchestratorId)).toHaveLength(2);

		// Kill before createConversation: card stays open after restart and confirming once starts exactly one co-orchestrator.
		await callOn(reopenedAgain.harness, reopenedAgain.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "pre-kill-co", goal: "Survive pre-confirm restart", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
		]);
		const beforeKillState = await webPageState(reopenedAgain, storeFile) as { startCards?: Array<StartCard & { hash: string }> };
		const preKillCard = beforeKillState.startCards!.find((c) => c.name === "pre-kill-co")!;
		expect(preKillCard).toBeDefined();
		await reopenedAgain.harness.close(context);
		openHarnesses.pop();
		const { host: afterPreKill } = await openHost();
		expect(await openOrchestrators(afterPreKill.harness, afterPreKill.orchestratorId)).toHaveLength(2);
		expect(await confirmStartCard(afterPreKill, { cardId: preKillCard.cardId, hash: preKillCard.hash, decision: "confirm" })).toBe("started");
		expect(await openOrchestrators(afterPreKill.harness, afterPreKill.orchestratorId)).toHaveLength(3);
	});

	it("returns a clear reason and keeps the card open when PRIORITY_MAX_ORCHESTRATORS=1 returns full", async () => {
		const { host } = await openHost();
		const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0 });
		openGateways.push(gateway);
		const base = `http://127.0.0.1:${gateway.port}`;

		await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "cap-one", goal: "First co", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
			{ name: "propose_orchestrator", args: { name: "cap-two", goal: "Second co", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
		]);
		const before = await webPageState(host, storeFile) as { startCards: Array<StartCard & { hash: string }> };
		const [c1, c2] = before.startCards;

		const prevCap = process.env.PRIORITY_MAX_ORCHESTRATORS;
		process.env.PRIORITY_MAX_ORCHESTRATORS = "1";
		try {
			const res1 = await fetch(`${base}/api/start-card`, {
				method: "POST",
				headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
				body: JSON.stringify({ cardId: c1!.cardId, hash: c1!.hash, decision: "confirm" }),
			});
			expect(res1.status).toBe(200);
			expect((await res1.json()) as { outcome: string }).toMatchObject({ outcome: "started" });

			const res2 = await fetch(`${base}/api/start-card`, {
				method: "POST",
				headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
				body: JSON.stringify({ cardId: c2!.cardId, hash: c2!.hash, decision: "confirm" }),
			});
			expect(res2.status).toBe(200);
			const body2 = (await res2.json()) as { outcome: string; reason?: string };
			expect(body2.outcome).toBe("full");
			expect(typeof body2.reason, "POST /api/start-card full outcome must include a reason string").toBe("string");
			expect(body2.reason!.trim().length).toBeGreaterThan(0);

			const after = await webPageState(host, storeFile) as { startCards: Array<{ cardId: string; name: string }> };
			expect(after.startCards.map((c) => c.cardId)).toContain(c2!.cardId);
		} finally {
			if (prevCap === undefined) delete process.env.PRIORITY_MAX_ORCHESTRATORS;
			else process.env.PRIORITY_MAX_ORCHESTRATORS = prevCap;
		}
	});

	it("starts 6 co-orchestrators (7 open including chief) when PRIORITY_MAX_ORCHESTRATORS is unset", async () => {
		const { confirmStartCard } = await loadConfirmStartModule();
		const prevCap = process.env.PRIORITY_MAX_ORCHESTRATORS;
		delete process.env.PRIORITY_MAX_ORCHESTRATORS;
		try {
			const { host } = await openHost();
			await callOn(host.harness, host.orchestratorId, Array.from({ length: 6 }, (_, i) => ({
				name: "propose_orchestrator",
				args: { name: `worker-${i + 1}`, goal: `Goal ${i + 1}`, orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL },
			})));
			const state = await webPageState(host, storeFile) as { startCards: Array<StartCard & { hash: string }> };
			expect(state.startCards).toHaveLength(6);
			for (const card of state.startCards) {
				expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");
			}
			const open = await openOrchestrators(host.harness, host.orchestratorId);
			expect(open).toHaveLength(7);
		} finally {
			if (prevCap !== undefined) process.env.PRIORITY_MAX_ORCHESTRATORS = prevCap;
		}
	});

	it("records and actually requests a custom non-default orchestratorModel and records custom teamLeadModel", async () => {
		const { confirmStartCard } = await loadConfirmStartModule();
		const { host, model } = await openHost({
			modelCheck: async () => null,
		});
		const customOrchModel = "faux/co-scripted";
		const customLeadModel = "custom/lead-model";
		await callOn(host.harness, host.orchestratorId, [
			{
				name: "propose_orchestrator",
				args: {
					name: "custom-model-co",
					goal: "Run with custom models",
					orchestratorModel: customOrchModel,
					teamLeadModel: customLeadModel,
				},
			},
		]);
		const state = await webPageState(host, storeFile) as { startCards: Array<StartCard & { hash: string }> };
		const card = state.startCards[0]!;
		expect(card.orchestratorModel).toBe(customOrchModel);
		expect(card.teamLeadModel).toBe(customLeadModel);

		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");
		const co = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "custom-model-co")!;
		await waitUntil(() => textsOf(host.harness, co.id, "assistant"), (texts) => texts.length > 0);

		const rec = readStoredOrchestrators(storeFile).find((r) => r.orchestratorId === co.id);
		expect(rec?.orchestratorModel).toBe(customOrchModel);
		expect(rec?.teamLeadModel).toBe(customLeadModel);

		const coReq = model.requests.find((r) => r.messages.some((m) => messageText(m).includes("Goal: Run with custom models")));
		expect(coReq).toBeDefined();
		expect(coReq!.model).toBe(customOrchModel);
	});

	it("grants ONLY the card's repo & secrets on the co-orchestrator start message and holds any ungranted secret/repo for engineer press", async () => {
		const { confirmStartCard } = await loadConfirmStartModule();
		const vaultDir = "/vault";
		const vaultFiles: Record<string, string> = {
			[`${vaultDir}/NPM_TOKEN`]: "npm-secret-12345678\n",
			[`${vaultDir}/EXTRA_KEY`]: "extra-secret-12345678\n",
			[`${vaultDir}/GITHUB_PERSONAL_ACCESS_TOKEN`]: "ghp-secret-12345678\n",
		};
		const { port: basePort } = fakeProcessPort(vaultFiles, {});
		const vaultPort: ProcessPort = {
			async run(argv, options) {
				if (argv[0] === "ls" && argv.at(-1) === vaultDir) {
					return { exitCode: 0, stdout: "NPM_TOKEN\nEXTRA_KEY\nGITHUB_PERSONAL_ACCESS_TOKEN\n", stderr: "" };
				}
				return basePort.run(argv, options);
			},
		};
		const redactor = createRedactor({ env: {}, keyNames: [] });
		const { host, model } = await openHost({
			ports: vaultPort,
			secrets: { vaultDir, redactor },
		});

		await callOn(host.harness, host.orchestratorId, [
			{
				name: "propose_orchestrator",
				args: {
					name: "grant-iso-co",
					goal: "Grant isolation goal",
					repo: "acme/app",
					secrets: ["NPM_TOKEN"],
					orchestratorModel: SCRIPTED_MODEL,
					teamLeadModel: SCRIPTED_MODEL,
				},
			},
		]);
		const state = await webPageState(host, storeFile) as { startCards: Array<StartCard & { hash: string }> };
		const card = state.startCards[0]!;

		let turnGrant: Awaited<ReturnType<typeof engineerGrant>> | undefined;
		let responded = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!responded && last?.role === "user" && messageText(last).includes("Goal: Grant isolation goal")) {
				responded = true;
				return [
					{ name: "start_team_lead", args: { name: "card-allowed", task: "Use repo:acme/app and secret:NPM_TOKEN" } },
					{ name: "start_team_lead", args: { name: "extra-secret", task: "Use repo:acme/app and secret:EXTRA_KEY" } },
					{ name: "start_team_lead", args: { name: "other-repo", task: "Use repo:other/repo and secret:NPM_TOKEN" } },
				];
			}
			return undefined;
		});

		// Hold briefly after tool results arrive or capture engineerGrant during the startMessage turn.
		model.holdMatching((messages) => messages.some((m) => m.role === "toolResult"));
		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");
		const co = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "grant-iso-co")!;
		await waitUntil(() => textsOf(host.harness, co.id, "user"), (t) => t.length > 0);
		turnGrant = await engineerGrant(host.harness, Number(co.id) as ConversationId, context, new Map());
		model.release();

		await waitUntil(() => textsOf(host.harness, co.id, "assistant"), (texts) => texts.some((t) => t.startsWith("Heard:") || t.length > 0));
		// Wait for the turn to settle and tool results to be recorded.
		await waitUntil(async () => (await (await host.harness.conversation(Number(co.id) as ConversationId, context))!.context(context)).messages.filter((m) => m.role === "toolResult"), (r) => r.length >= 3);

		// Grant from startMessage grants ONLY acme/app and NPM_TOKEN.
		expect(turnGrant.typed).toBe(true);
		expect(turnGrant.secrets).toEqual(["NPM_TOKEN"]);
		expect([...turnGrant.repos]).toEqual(["acme/app"]);
		expect(missingGrant("repo:acme/app secret:NPM_TOKEN", turnGrant)).toBeNull();
		expect(missingGrant("repo:other/repo secret:EXTRA_KEY", turnGrant)).toEqual({
			secrets: ["EXTRA_KEY"],
			repo: { owner: "other", name: "repo" },
		});

		// Card's repo & secret started 1 lead immediately; ungranted secret & repo held on grant attention items.
		expect(host.teamLeads().map((l) => l.task)).toEqual(["Use repo:acme/app and secret:NPM_TOKEN"]);
		const afterState = await webPageState(host, storeFile) as { attention: Array<{ kind?: string; actionHash: string; orchestratorId?: string; text: string }> };
		const grantItems = afterState.attention.filter((a) => a.kind === "grant" && a.orchestratorId === co.id);
		expect(grantItems).toHaveLength(2);
		expect(grantItems.some((a) => a.text.includes("EXTRA_KEY"))).toBe(true);
		expect(grantItems.some((a) => a.text.includes("other/repo"))).toBe(true);

		// Pressing Allow on one held grant item starts that team lead.
		const extraItem = grantItems.find((a) => a.text.includes("EXTRA_KEY"))!;
		expect(await pressItem(host, extraItem.actionHash, "allow")).toBe("sent");
		expect(host.teamLeads().some((l) => l.task.includes("EXTRA_KEY"))).toBe(true);
	});

	it("refuses a queued board write immediately on restart and refuses propose_orchestrator called from a co-orchestrator", async () => {
		const { confirmStartCard } = await loadConfirmStartModule();
		const { host, model } = await openHost();
		await callOn(host.harness, host.orchestratorId, [
			{ name: "propose_orchestrator", args: { name: "queued-co", goal: "Queued board test", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } },
		]);
		const state = await webPageState(host, storeFile) as { startCards: Array<StartCard & { hash: string }> };
		const card = state.startCards[0]!;
		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");
		const coId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "queued-co")!.id;
		await waitUntil(() => textsOf(host.harness, coId, "assistant"), (texts) => texts.length > 0);

		// Calling propose_orchestrator directly on co-orchestrator must fail.
		const proposeAttempt = await callOn(host.harness, coId, [
			{ name: "propose_orchestrator", args: { name: "nested-co", goal: "Not allowed" } },
		]);
		expect(proposeAttempt[0]?.isError).toBe(true);

		// Queue a board-write input while co-orchestrator is held, close host, reopen on same store.
		model.holdMatching((msgs) => msgs.some((m) => messageText(m).includes("hold-before-close")));
		const coConv = (await host.harness.conversation(Number(coId) as ConversationId, context))!;
		await coConv.submit({ type: "input", content: "hold-before-close", requestId: "hold-1", whenBusy: "followUp" }, context);
		await coConv.submit(
			{
				type: "input",
				content: `CALL ${JSON.stringify([{ name: "board", args: { action: "post", channel_name: "findings", text: "Queued restart write" } }])}`,
				requestId: "queued-write-1",
				whenBusy: "followUp",
			},
			context,
		);
		await host.harness.close(context);
		openHarnesses.pop();
		model.release();

		const { host: reopened } = await openHost();
		const reopenedConv = (await reopened.harness.conversation(Number(coId) as ConversationId, context))!;
		const results = await waitUntil(
			async () => (await reopenedConv.context(context)).messages.filter((m) => m.role === "toolResult"),
			(r) => r.some((m) => messageText(m).includes("board_post")),
		);
		const queuedResult = results.find((m) => (m as { toolName: string }).toolName === "board" && messageText(m).includes("board_post"));
		expect(queuedResult).toBeDefined();
		expect((queuedResult as { isError?: boolean }).isError).toBe(true);
		const storage = await openNodeSqliteStorage(storeFile);
		try {
			const saved = await readSavedThreads(storage, Number(reopened.orchestratorId) as ConversationId, context);
			expect(JSON.stringify(saved)).not.toContain("Queued restart write");
		} finally {
			await storage.close(context);
		}
	});
});
