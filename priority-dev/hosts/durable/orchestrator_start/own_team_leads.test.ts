import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message, Tool } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { type ConversationId, type Harness, UsageDoc } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { policyFromFile } from "../../../core/policy_execution/priority_policy.ts";
import { openAttentionItems } from "../attention_notification/attention_item.ts";
import { testClock } from "../board_wake/wake_host.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { goalSpend, setCostTarget } from "../cost_target/goal_spend.ts";
import { guardGoalExecution } from "../cost_target/stop_at_target.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { WEB_ANSWER_INTRO } from "../engineer_channels/web_channel.ts";
import { serveWebPage } from "../engineer_channels/web_gateway.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { openOrchestrators } from "../orchestrator_registry/orchestrator_records.ts";
import type { PolicySource } from "../policy_source/policy_source.ts";
import { createRedactor } from "../secret_sharing/secret_redaction.ts";
import type { LeadStats, TeamLeadRecord, TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { seatCallStore } from "../team_lead_board/seat_calls/seat_call_store.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import { type OversightHost, type OversightHostOptions, startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { teamLeadRecord } from "../team_lead_registry/team_lead_records.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { FakeDocument, type FakeElement } from "../test_support/fake_page_document.ts";
import { STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { messageLine, sessionTextAt } from "../test_support/steer_gate_modules.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { idsOf, type WebPageState } from "../test_support/web_channel_modules.ts";
import { confirmStartCard } from "./confirm_start.ts";
import type { StartCard } from "./start_card.ts";

// Slice 3 of chief-orchestrator/C1: "A co-orchestrator runs its own team lead".

const TIMEOUT = 60_000;
const VAULT_DIR = "/vault";
const VAULT_VALUES: Record<string, string> = {
	[`${VAULT_DIR}/NPM_TOKEN`]: "npm-secret-12345678\n",
	[`${VAULT_DIR}/STRIPE_KEY`]: "stripe-secret-12345678\n",
	[`${VAULT_DIR}/OTHER_KEY`]: "other-secret-12345678\n",
	[`${VAULT_DIR}/OTHER_TOKEN`]: "other-token-12345678\n",
	[`${VAULT_DIR}/GITHUB_PERSONAL_ACCESS_TOKEN`]: "ghp-secret-12345678\n",
};

type CapturedRequest = {
	model: string;
	tools: Tool[];
	messages: Message[];
};

function scriptedToolModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }, { id: "co-scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const requests: CapturedRequest[] = [];
	let responder: ((messages: Message[]) => { name: string; args: Record<string, unknown> }[] | undefined) | undefined;
	let textResponder: ((messages: Message[]) => string | undefined) | undefined;
	let toolResultResponder: ((messages: Message[]) => { name: string; args: Record<string, unknown> }[] | undefined) | undefined;

	const router: FauxResponseFactory = async ({ messages }, _options, _state, requestedModel) => {
		requests.push({ model: `${requestedModel.provider}/${requestedModel.id}`, tools: [], messages });
		const last = [...messages].reverse().find((m) => m.role !== "system");
		const text = messageText(last);
		if (last?.role === "user") {
			const planned = responder?.(messages);
			if (planned !== undefined) {
				return fauxAssistantMessage(
					planned.map((call) => fauxToolCall(call.name, call.args)),
					{ stopReason: "toolUse" },
				);
			}
			const reply = textResponder?.(messages);
			if (reply !== undefined) {
				return fauxAssistantMessage(fauxText(reply));
			}
			if (text.startsWith("CALL ")) {
				const calls = JSON.parse(text.slice(5)) as { name: string; args: Record<string, unknown> }[];
				return fauxAssistantMessage(
					calls.map((call) => fauxToolCall(call.name, call.args)),
					{ stopReason: "toolUse" },
				);
			}
		} else if (last?.role === "toolResult") {
			const planned = toolResultResponder?.(messages);
			if (planned !== undefined) {
				return fauxAssistantMessage(
					planned.map((call) => fauxToolCall(call.name, call.args)),
					{ stopReason: "toolUse" },
				);
			}
		}
		return fauxAssistantMessage(fauxText(`Heard: ${text.slice(0, 60)}`));
	};
	faux.setResponses(Array.from({ length: 200 }, () => router));
	return {
		models,
		requests,
		respondWith(fn: ((messages: Message[]) => { name: string; args: Record<string, unknown> }[] | undefined) | undefined) {
			responder = fn;
		},
		respondTextWith(fn: ((messages: Message[]) => string | undefined) | undefined) {
			textResponder = fn;
		},
		respondOnToolResult(fn: ((messages: Message[]) => { name: string; args: Record<string, unknown> }[] | undefined) | undefined) {
			toolResultResponder = fn;
		},
	};
}

function multiLeadRoute(files: Record<string, string>) {
	let nextIndex = 1;
	let stopHandler: Parameters<TeamLeadRoute["onStop"]>[0] | undefined;
	let unreadHandler: Parameters<NonNullable<TeamLeadRoute["onUnreadStop"]>>[0] | undefined;
	let boardRef: TeamLeadBoard | undefined;
	const startCalls: { childId: string; task: string; model?: string; subAgentModel?: string; secrets?: string[] }[] = [];
	const steered: { childId: string; text: string }[] = [];
	const stopped: string[] = [];
	const restarted: string[] = [];
	const statsByLead = new Map<string, LeadStats | null>();

	const route: TeamLeadRoute = {
		repos: true,
		async start(task, options) {
			const childId = `team-lead-${nextIndex++}`;
			const sessionFile = `/tmp/priority-dev/sessions/${childId}.jsonl`;
			files[sessionFile] = sessionTextAt([
				messageLine(`leaf-${childId}-1`, "root", "assistant", [{ type: "text", text: `Work done by ${childId}.` }]),
			]);
			startCalls.push({
				childId,
				task,
				...(options?.model === undefined ? {} : { model: options.model }),
				...(options?.subAgentModel === undefined ? {} : { subAgentModel: options.subAgentModel }),
				...(options?.secrets === undefined ? {} : { secrets: [...options.secrets] }),
			});
			const started = {
				childId,
				sessionFile,
				...(options?.model === undefined ? {} : { model: options.model }),
				...(options?.subAgentModel === undefined ? {} : { subAgentModel: options.subAgentModel }),
				...(options?.secrets === undefined ? {} : { secrets: [...options.secrets] }),
			};
			await options?.onStarted?.(started);
			return started;
		},
		onStop(handler) {
			stopHandler = handler;
		},
		onUnreadStop(handler) {
			unreadHandler = handler;
		},
		async steer(childId, text) {
			steered.push({ childId, text });
			return "queued";
		},
		async restart(childId) {
			restarted.push(childId);
		},
		async stop(childId) {
			stopped.push(childId);
		},
		running: () => true,
		stats: async (childId) => statsByLead.get(childId) ?? null,
		onBoard(board) {
			boardRef = board;
		},
	};

	return {
		route,
		startCalls,
		steered,
		stopped,
		restarted,
		board: () => boardRef!,
		figures(childId: string, stats: LeadStats | null) {
			statsByLead.set(childId, stats);
		},
		async stop(leafId: string, childId: string) {
			if (stopHandler === undefined) throw new Error("onStop not registered");
			await stopHandler({ childId, leafId });
		},
		async unreadStop(cause: string, childId: string) {
			if (unreadHandler === undefined) throw new Error("onUnreadStop not registered");
			await unreadHandler({ childId, cause });
		},
	};
}

function vaultPorts(files: Record<string, string>): ProcessPort {
	return {
		async run(argv) {
			if (argv[0] === "ls" && argv.at(-1) === VAULT_DIR) {
				return { exitCode: 0, stdout: "NPM_TOKEN\nSTRIPE_KEY\nOTHER_KEY\nOTHER_TOKEN\nGITHUB_PERSONAL_ACCESS_TOKEN\n", stderr: "" };
			}
			if (argv.includes("priority") && argv.includes("read")) {
				const file = Object.keys(files).find((name) => argv.includes(name));
				if (file === undefined) return { exitCode: 1, stdout: "", stderr: "read failed" };
				const child = file.split("/").pop()!.replace(".jsonl", "");
				return {
					exitCode: 0,
					stdout: JSON.stringify({
						...STEERABLE_READ_OUTPUT,
						session_id: `sess-${child}`,
						leaf_id: `leaf-${child}-1`,
						digest: { ran: `Digest for ${child}.`, result: "Step completed.", open_items: [], decisions: [] },
					}),
					stderr: "",
				};
			}
			const file = sessionReadOf(argv);
			if (file !== undefined) {
				const text = files[file] ?? VAULT_VALUES[file];
				return text === undefined ? { exitCode: 1, stdout: "", stderr: `${argv[0]}: ${file}: No such file or directory` } : { exitCode: 0, stdout: text, stderr: "" };
			}
			return { exitCode: 127, stdout: "", stderr: `unsupported command: ${argv.join(" ")}` };
		},
	};
}

function askPolicySource(): PolicySource {
	const policy = policyFromFile({
		version: 1,
		rules: [
			{ id: "continue-nudge", kinds: ["continue"], verdict: "ALLOW" },
			{ id: "orchestrator-reply", kinds: ["reply", "board-post"], verdict: "ASK", scope: "steer" },
			{ id: "board-steer", kinds: ["board-steer"], verdict: "ALLOW" },
		],
	});
	return {
		current: () => policy,
		answerSwitch: () => ({ state: "off" }),
		setAnswers: async () => "off",
	};
}

let dir: string;
let storeFile: string;
const openHarnesses: Harness[] = [];
const openClosers: (() => Promise<unknown>)[] = [];
const savedGlobals = new Map<string, PropertyDescriptor | undefined>();

function stubGlobal(name: string, value: unknown): void {
	if (!savedGlobals.has(name)) savedGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
	Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "own-team-leads-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	vi.useRealTimers();
	vi.resetModules();
	for (const [name, descriptor] of savedGlobals) {
		if (descriptor === undefined) delete (globalThis as Record<string, unknown>)[name];
		else Object.defineProperty(globalThis, name, descriptor);
	}
	savedGlobals.clear();
	for (const close of openClosers.splice(0).reverse()) await close();
	for (const harness of openHarnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openScene(opts: {
	configFile?: string;
	policy?: PolicySource;
	clock?: ReturnType<typeof testClock>;
	modelCheck?: OversightHostOptions["modelCheck"];
} = {}) {
	const files: Record<string, string> = {};
	const fake = multiLeadRoute(files);
	const model = scriptedToolModel();
	const notifications = await fakeNotifier(storeFile);
	const redactor = createRedactor({ env: {}, keyNames: [] });
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: model.models,
		route: fake.route,
		ports: vaultPorts(files),
		notifier: notifications.notifier,
		secrets: { vaultDir: VAULT_DIR, redactor },
		...(opts.configFile === undefined ? {} : { configFile: opts.configFile }),
		...(opts.policy === undefined ? {} : { policy: opts.policy }),
		...(opts.clock === undefined ? {} : { now: opts.clock.now, wake: { setTimer: opts.clock.setTimer } }),
		modelCheck: opts.modelCheck ?? (async () => null),
	});
	openHarnesses.push(host.harness);
	return { host, fake, model, notifications, files };
}

type ToolCallResult = {
	toolName: string;
	isError: boolean;
	text: string;
	details: Record<string, unknown>;
};

async function callOn(harness: Harness, conversationId: string, calls: { name: string; args: Record<string, unknown> }[]): Promise<ToolCallResult[]> {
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

async function proposeAndConfirm(
	host: OversightHost,
	args: { name: string; goal: string; repo?: string; secrets?: string[]; orchestratorModel?: string; teamLeadModel?: string },
): Promise<string> {
	const res = await callOn(host.harness, host.orchestratorId, [{ name: "propose_orchestrator", args }]);
	expect(res[0]?.isError, res[0]?.text).toBe(false);
	const state = (await webPageState(host, storeFile)) as { startCards?: Array<StartCard & { hash: string }> };
	const card = state.startCards!.find((c) => c.name === args.name)!;
	expect(card, `expected start card for ${args.name}`).toBeDefined();
	expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");
	const co = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === args.name)!;
	await waitUntil(() => isIdle(host.harness, co.id), Boolean);
	return co.id;
}

function isRefused(res: ToolCallResult): boolean {
	return res.isError || res.details.refused === true || res.text.includes("started: none") || /unknown team lead/i.test(res.text);
}

describe("1. Co-orchestrator starts its own team lead with card names only", { timeout: TIMEOUT }, () => {
	it("starts immediately with NO engineer press when requesting card repo and secrets, persists orchestratorId === coId, and uses the card's teamLeadModel", async () => {
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, `version: 1\nmodels:\n  orchestrator: ${SCRIPTED_MODEL}\n  team_lead: faux/host-default-lead\n`);
		const { host, fake, model } = await openScene({ configFile });

		await callOn(host.harness, host.orchestratorId, [
			{
				name: "propose_orchestrator",
				args: {
					name: "co-card-only",
					goal: "Build feature from card",
					repo: "acme/app",
					secrets: ["NPM_TOKEN"],
					orchestratorModel: SCRIPTED_MODEL,
					teamLeadModel: "faux/card-lead-model",
				},
			},
		]);
		const state = (await webPageState(host, storeFile)) as { startCards: Array<StartCard & { hash: string }> };
		const card = state.startCards[0]!;

		let called = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!called && last?.role === "user" && messageText(last).includes("Goal: Build feature from card")) {
				called = true;
				return [{ name: "start_team_lead", args: { name: "co-lead", repo: "acme/app", task: "Work with secret:NPM_TOKEN" } }];
			}
			return undefined;
		});

		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");
		const coId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "co-card-only")!.id;
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		await waitUntil(async () => fake.startCalls, (calls) => calls.length >= 1);

		// Started immediately with NO engineer press.
		expect(fake.startCalls).toHaveLength(1);
		const items = await openAttentionItems(host.harness, host.storage);
		expect(items.filter((i) => i.kind === "grant")).toEqual([]);

		// Persisted with orchestratorId === coId and using the card's teamLeadModel.
		const childId = fake.startCalls[0]!.childId;
		expect(fake.startCalls[0]!.model).toBe("faux/card-lead-model");
		const record = await teamLeadRecord(host.harness, childId);
		expect(record?.orchestratorId).toBe(coId);
		expect(record?.model).toBe("faux/card-lead-model");
		expect(host.teamLeads().find((l) => l.childId === childId)?.orchestratorId).toBe(coId);
	});

	it("waits on a grant AttentionItem with orchestratorId === coId when requesting an ungranted secret or ungranted repo", async () => {
		const { host, fake } = await openScene();
		const coId = await proposeAndConfirm(host, {
			name: "co-ungranted",
			goal: "Run card goal",
			repo: "acme/app",
			secrets: ["NPM_TOKEN"],
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});

		const results = await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "bad-secret-lead", repo: "acme/app", task: "Use secret:STRIPE_KEY" } },
			{ name: "start_team_lead", args: { name: "bad-repo-lead", repo: "acme/other", task: "Use acme/other" } },
		]);

		expect(fake.startCalls).toHaveLength(0);
		expect(results.every(isRefused)).toBe(true);

		const items = (await openAttentionItems(host.harness, host.storage)).filter((i) => i.kind === "grant");
		expect(items).toHaveLength(2);
		for (const item of items) {
			expect(item.orchestratorId).toBe(coId);
		}
		expect(items.some((i) => i.text.includes("STRIPE_KEY"))).toBe(true);
		expect(items.some((i) => i.text.includes("acme/other"))).toBe(true);
	});
});

describe("2. Owner isolation across every team lead tool and board members", { timeout: TIMEOUT }, () => {
	it("refuses steer_team_lead, take_down_team_lead, session_transcript, restart_team_lead, and inspect_workspace across owners (by name and by childId)", async () => {
		const { host, fake } = await openScene();

		// Chief starts chief-lead
		const chiefRes = await callOn(host.harness, host.orchestratorId, [
			{ name: "start_team_lead", args: { name: "chief-lead", task: "Chief work" } },
		]);
		expect(chiefRes[0]?.isError).toBe(false);
		const chiefLeadId = fake.startCalls[0]!.childId;

		// Co-orchestrator starts co-lead
		const coId = await proposeAndConfirm(host, {
			name: "co-iso",
			goal: "Co isolation goal",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		const coRes = await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Co work" } },
		]);
		expect(coRes[0]?.isError).toBe(false);
		const coLeadId = fake.startCalls[1]!.childId;

		// Chief trying tools on co-lead (by name and by childId) MUST BE REFUSED
		const chiefOnCo = await callOn(host.harness, host.orchestratorId, [
			{ name: "steer_team_lead", args: { childId: "co-lead", text: "Hijack by name" } },
			{ name: "steer_team_lead", args: { childId: coLeadId, text: "Hijack by id" } },
			{ name: "take_down_team_lead", args: { childId: "co-lead" } },
			{ name: "take_down_team_lead", args: { childId: coLeadId } },
			{ name: "session_transcript", args: { childId: "co-lead" } },
			{ name: "session_transcript", args: { childId: coLeadId } },
			{ name: "restart_team_lead", args: { childId: "co-lead" } },
			{ name: "restart_team_lead", args: { childId: coLeadId } },
			{ name: "inspect_workspace", args: { childId: "co-lead", question: "Secret?" } },
		]);
		for (const res of chiefOnCo) {
			expect(isRefused(res), `expected chief ${res.toolName} on co-lead to be refused, got: ${res.text}`).toBe(true);
		}
		expect(chiefOnCo[0]!.text).not.toContain("co-lead");

		// Co-orchestrator trying tools on chief-lead (by name and by childId) MUST BE REFUSED
		const coOnChief = await callOn(host.harness, coId, [
			{ name: "steer_team_lead", args: { childId: "chief-lead", text: "Co hijack by name" } },
			{ name: "steer_team_lead", args: { childId: chiefLeadId, text: "Co hijack by id" } },
			{ name: "take_down_team_lead", args: { childId: "chief-lead" } },
			{ name: "take_down_team_lead", args: { childId: chiefLeadId } },
			{ name: "session_transcript", args: { childId: "chief-lead" } },
			{ name: "session_transcript", args: { childId: chiefLeadId } },
			{ name: "restart_team_lead", args: { childId: "chief-lead" } },
			{ name: "restart_team_lead", args: { childId: chiefLeadId } },
			{ name: "inspect_workspace", args: { childId: "chief-lead", question: "Secret?" } },
		]);
		for (const res of coOnChief) {
			expect(isRefused(res), `expected co ${res.toolName} on chief-lead to be refused, got: ${res.text}`).toBe(true);
		}
		expect(coOnChief[0]!.text).not.toContain("chief-lead");

		// Neither lead was steered, stopped, or restarted by the other owner
		expect(fake.steered).toEqual([]);
		expect(fake.stopped).toEqual([]);
		expect(fake.restarted).toEqual([]);

		// Each owner CAN operate on its own team lead
		const ownChief = await callOn(host.harness, host.orchestratorId, [
			{ name: "session_transcript", args: { childId: "chief-lead" } },
			{ name: "steer_team_lead", args: { childId: "chief-lead", text: "Chief continue" } },
		]);
		expect(ownChief[0]?.isError).toBe(false);
		expect(ownChief[0]?.text).toContain(chiefLeadId);
		expect(ownChief[1]?.isError).toBe(false);

		const ownCo = await callOn(host.harness, coId, [
			{ name: "session_transcript", args: { childId: "co-lead" } },
			{ name: "steer_team_lead", args: { childId: "co-lead", text: "Co continue" } },
			{ name: "take_down_team_lead", args: { childId: "co-lead" } },
		]);
		expect(ownCo[0]?.isError).toBe(false);
		expect(ownCo[0]?.text).toContain(coLeadId);
		expect(ownCo[1]?.isError).toBe(false);
		expect(ownCo[2]?.isError).toBe(false);
		expect(fake.stopped).toEqual([coLeadId]);
	});

	it("teamLeadBoard members returns ONLY the caller's own team leads, and board_post writes only to the caller's own board family", async () => {
		const { host, fake } = await openScene();

		await callOn(host.harness, host.orchestratorId, [
			{ name: "start_team_lead", args: { name: "chief-lead", task: "Chief work" } },
		]);
		const chiefLeadId = fake.startCalls[0]!.childId;

		const coId = await proposeAndConfirm(host, {
			name: "co-board-owner",
			goal: "Own board test",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Co work" } },
		]);
		const coLeadId = fake.startCalls[1]!.childId;

		const parseMembers = (raw: string) => {
			const jsonStr = JSON.parse(/\n(.*)\n/.exec(raw)![1]!) as string;
			return (JSON.parse(jsonStr) as { members: { name: string; address: string; you?: true }[] }).members;
		};

		const chiefBoardMembersRes = await fake.board().callBoard(chiefLeadId, "m-chief", { action: "members" });
		expect(chiefBoardMembersRes.ok).toBe(true);
		const chiefMemberNames = parseMembers(chiefBoardMembersRes.text!).map((m) => m.name);
		expect(chiefMemberNames).toEqual(["orchestrator", "chief-lead"]);

		const coBoardMembersRes = await fake.board().callBoard(coLeadId, "m-co", { action: "members" });
		expect(coBoardMembersRes.ok).toBe(true);
		const coMemberNames = parseMembers(coBoardMembersRes.text!).map((m) => m.name);
		expect(coMemberNames).toEqual(["orchestrator", "co-lead"]);

		// Co-orchestrator board_post lands on coId's board, NOT chief's board.
		const postRes = await callOn(host.harness, coId, [
			{ name: "board_post", args: { action: "post", new_channel_name: "findings", text: "Co private finding" } },
		]);
		expect(postRes[0]?.isError).toBe(false);

		const storage = await openNodeSqliteStorage(storeFile);
		try {
			const chiefThreads = await readSavedThreads(storage, Number(host.orchestratorId) as ConversationId, context);
			const coThreads = await readSavedThreads(storage, Number(coId) as ConversationId, context);
			expect(JSON.stringify(chiefThreads)).not.toContain("Co private finding");
			expect(JSON.stringify(coThreads)).toContain("Co private finding");
		} finally {
			await storage.close(context);
		}
	});
});

describe("3. Stops, blockers, board wakes, and engineer presses route to the owner, NOT the chief", { timeout: TIMEOUT }, () => {
	it("delivers stops and unread stops of co-lead to coId, NOT the chief conversation", async () => {
		const { host, fake } = await openScene();
		const coId = await proposeAndConfirm(host, {
			name: "co-stops",
			goal: "Stop routing test",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Run step" } },
		]);
		const coLeadId = fake.startCalls[0]!.childId;

		const chiefBefore = await textsOf(host.harness, host.orchestratorId, "user");
		await fake.stop(`leaf-${coLeadId}-1`, coLeadId);
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);

		const coAfterStop = await textsOf(host.harness, coId, "user");
		const chiefAfterStop = await textsOf(host.harness, host.orchestratorId, "user");
		expect(coAfterStop.some((t) => t.includes(`<team-lead-data childId="${coLeadId}">`))).toBe(true);
		expect(chiefAfterStop).toEqual(chiefBefore);

		// Unread stop of co-lead also delivers to coId, NOT chief
		await fake.unreadStop("session lost", coLeadId);
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);

		const coAfterUnread = await textsOf(host.harness, coId, "user");
		const chiefAfterUnread = await textsOf(host.harness, host.orchestratorId, "user");
		expect(coAfterUnread.some((t) => t.includes("session lost"))).toBe(true);
		expect(chiefAfterUnread).toEqual(chiefBefore);
	});

	it("routes raise_blocker and board post wakes from co-lead to coId, NOT chief", async () => {
		const clock = testClock();
		const { host, fake } = await openScene({ clock });
		const coId = await proposeAndConfirm(host, {
			name: "co-wakes",
			goal: "Wake routing test",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Work on task" } },
		]);
		const coLeadId = fake.startCalls[0]!.childId;
		const chiefBefore = await textsOf(host.harness, host.orchestratorId, "user");

		const blockerRes = await fake.board().callBoard(coLeadId, "blocker-co-1", {
			action: "raise_blocker",
			problem: "Need schema decision",
			tried: "Checked existing types",
			need: "Confirm field name",
		});
		expect(blockerRes.ok, blockerRes.reason).toBe(true);

		const postRes = await fake.board().callBoard(coLeadId, "post-co-1", {
			action: "post",
			new_channel_name: "findings",
			text: "Co lead finding for owner",
			agents_to_notify: ["/root"],
		});
		expect(postRes.ok, postRes.reason).toBe(true);

		clock.advance(5000);
		const coUsers = await waitUntil(
			() => textsOf(host.harness, coId, "user"),
			(texts) => texts.some((t) => t.includes("Need schema decision")) && texts.some((t) => t.includes("Co lead finding for owner")),
			3000,
		);
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);

		expect(coUsers.some((t) => t.includes("Need schema decision"))).toBe(true);
		expect(coUsers.some((t) => t.includes("Co lead finding for owner"))).toBe(true);
		expect(await textsOf(host.harness, host.orchestratorId, "user")).toEqual(chiefBefore);

		const storage = await openNodeSqliteStorage(storeFile);
		try {
			const chiefThreads = await readSavedThreads(storage, Number(host.orchestratorId) as ConversationId, context);
			const coThreads = await readSavedThreads(storage, Number(coId) as ConversationId, context);
			expect(JSON.stringify(chiefThreads)).not.toContain("Need schema decision");
			expect(JSON.stringify(coThreads)).toContain("Need schema decision");
		} finally {
			await storage.close(context);
		}
	});

	it("pressing Allow or Deny on coId's held start, held steer, and held post tells/resumes coId, NOT chief", async () => {
		const { host, fake } = await openScene({ policy: askPolicySource() });
		const coId = await proposeAndConfirm(host, {
			name: "co-presses",
			goal: "Press routing test",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Initial task" } },
		]);
		const coLeadId = fake.startCalls[0]!.childId;

		// Open held start items (for Allow and Deny), held steer items (for Allow and Deny), and held post items (for Allow and Deny)
		await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "held-allow", task: "Use secret:STRIPE_KEY" } },
			{ name: "start_team_lead", args: { name: "held-deny", task: "Use secret:OTHER_KEY" } },
			{ name: "steer_team_lead", args: { childId: coLeadId, text: "Held steer allow" } },
			{ name: "steer_team_lead", args: { childId: coLeadId, text: "Held steer deny" } },
			{ name: "board_post", args: { action: "post", new_channel_name: "findings", text: "Held post allow" } },
			{ name: "board_post", args: { action: "post", new_channel_name: "findings", text: "Held post deny" } },
		]);

		const items = await openAttentionItems(host.harness, host.storage);
		const grantAllow = items.find((i) => i.kind === "grant" && i.text.includes("STRIPE_KEY"))!;
		const grantDeny = items.find((i) => i.kind === "grant" && i.text.includes("OTHER_KEY"))!;
		const steerAllow = items.find((i) => i.childId === coLeadId && i.text.includes("Held steer allow"))!;
		const steerDeny = items.find((i) => i.childId === coLeadId && i.text.includes("Held steer deny"))!;
		const postAllow = items.find((i) => i.childId === undefined && i.text.includes("Held post allow"))!;
		const postDeny = items.find((i) => i.childId === undefined && i.text.includes("Held post deny"))!;
		for (const item of [grantAllow, grantDeny, steerAllow, steerDeny, postAllow, postDeny]) {
			expect(item).toBeDefined();
			expect(item.orchestratorId).toBe(coId);
		}

		const chiefBefore = await textsOf(host.harness, host.orchestratorId, "user");

		expect(await pressItem(host, grantAllow.actionHash, "allow")).toBe("sent");
		expect(await pressItem(host, grantDeny.actionHash, "deny")).toBe("denied");
		expect(await pressItem(host, steerAllow.actionHash, "allow")).toBe("sent");
		expect(await pressItem(host, steerDeny.actionHash, "deny")).toBe("denied");
		expect(await pressItem(host, postAllow.actionHash, "allow")).toBe("sent");
		expect(await pressItem(host, postDeny.actionHash, "deny")).toBe("denied");

		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);

		const coUsers = await textsOf(host.harness, coId, "user");
		for (const item of [grantAllow, grantDeny, steerAllow, steerDeny, postAllow, postDeny]) {
			expect(
				coUsers.some((t) => t.includes(`attention item #${item.number}`)),
				`expected coId to be told about attention item #${item.number}`,
			).toBe(true);
		}
		// Chief conversation must NOT receive any of coId's press notices
		expect(await textsOf(host.harness, host.orchestratorId, "user")).toEqual(chiefBefore);

		// Held post Allow must land on coId's board, NOT chief's board
		const storage = await openNodeSqliteStorage(storeFile);
		try {
			const chiefThreads = await readSavedThreads(storage, Number(host.orchestratorId) as ConversationId, context);
			const coThreads = await readSavedThreads(storage, Number(coId) as ConversationId, context);
			expect(JSON.stringify(chiefThreads)).not.toContain("Held post allow");
			expect(JSON.stringify(coThreads)).toContain("Held post allow");
		} finally {
			await storage.close(context);
		}
	});
});

describe("4. Owner scoping on S2 goal spend & S3 Slice 10 goal repo grant", { timeout: TIMEOUT }, () => {
	it("counts co-lead + coId spend toward coId's goalSpend and keeps chief's goalSpend isolated", async () => {
		const { host, fake } = await openScene();

		await callOn(host.harness, host.orchestratorId, [
			{ name: "start_team_lead", args: { name: "chief-lead", task: "Chief work" } },
		]);
		const chiefLeadId = fake.startCalls[0]!.childId;

		const coId = await proposeAndConfirm(host, {
			name: "co-spend",
			goal: "Scoped spend test",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Co work" } },
		]);
		const coLeadId = fake.startCalls[1]!.childId;

		await host.harness.commit(async (tx) => {
			const chiefUsage = await tx.doc(UsageDoc, Number(host.orchestratorId) as ConversationId);
			chiefUsage.models[SCRIPTED_MODEL] = {
				input: 100,
				output: 50,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 150,
				cost: { input: 0.75, output: 0.5, cacheRead: 0, cacheWrite: 0, total: 1.25 },
			};
			const coUsage = await tx.doc(UsageDoc, Number(coId) as ConversationId);
			coUsage.models[SCRIPTED_MODEL] = {
				input: 40,
				output: 20,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 60,
				cost: { input: 0.25, output: 0.15, cacheRead: 0, cacheWrite: 0, total: 0.4 },
			};
		}, BACKGROUND_CONTEXT);

		fake.figures(chiefLeadId, { percent: 10, window: 1000, cost: 2.0 });
		fake.figures(coLeadId, { percent: 10, window: 1000, cost: 0.75 });
		await fake.stop(`leaf-${chiefLeadId}-1`, chiefLeadId);
		await fake.stop(`leaf-${coLeadId}-1`, coLeadId);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);
		await waitUntil(() => isIdle(host.harness, coId), Boolean);

		const chiefSpend = await goalSpend(host, storeFile, { orchestratorId: host.orchestratorId });
		const coSpend = await goalSpend(host, storeFile, { orchestratorId: coId });

		expect(chiefSpend.usd).toBeCloseTo(3.25, 6);
		expect(coSpend.usd).toBeCloseTo(1.15, 6);

		// Cost target on coId stops only coId / co-lead, NOT chief / chief-lead
		await setCostTarget(host.harness, { orchestratorId: coId }, 1.0);
		expect(await guardGoalExecution(host, { orchestratorId: coId }, { abortTurn: false })).toBe(false);
		expect(await guardGoalExecution(host, { childId: coLeadId }, { abortTurn: false })).toBe(false);
		expect(await guardGoalExecution(host, { orchestratorId: "root" }, { abortTurn: false })).toBe(true);
		expect(await guardGoalExecution(host, { childId: chiefLeadId }, { abortTurn: false })).toBe(true);
	});

	it("allowing a repo on a grant item for coId grants it for coId's goal without granting it to chief", async () => {
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, "version: 1\nrepo_access:\n  acme/other: [OTHER_TOKEN]\n");
		const { host, fake, model } = await openScene({ configFile });

		// Start chief on an ENGINEER_ENTRY Goal: turn as entry 1 so chief's goal entry id can match coId's first entry id.
		let chiefGoalDone = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!chiefGoalDone && last?.role === "user" && messageText(last).includes("Goal: Chief baseline")) {
				chiefGoalDone = true;
				return [
					{ name: "start_team_lead", args: { name: "chief-base", task: "Chief baseline lead" } },
					{
						name: "propose_orchestrator",
						args: {
							name: "co-repo-grant",
							goal: "Co repo grant goal",
							repo: "acme/app",
							secrets: ["NPM_TOKEN"],
							orchestratorModel: SCRIPTED_MODEL,
							teamLeadModel: SCRIPTED_MODEL,
						},
					},
				];
			}
			return undefined;
		});
		await admitHostInput(host.harness, host.orchestratorId, "From engineer via web:\n\nGoal: Chief baseline", "chief-goal-1", ENGINEER_ENTRY);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);
		await waitUntil(async () => fake.startCalls, (calls) => calls.length >= 1);
		const chiefLeadId = fake.startCalls[0]!.childId;

		const state = (await webPageState(host, storeFile)) as { startCards: Array<StartCard & { hash: string }> };
		const card = state.startCards[0]!;
		let coStartedFirst = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!coStartedFirst && last?.role === "user" && messageText(last).includes("Goal: Co repo grant goal")) {
				coStartedFirst = true;
				return [{ name: "start_team_lead", args: { name: "co-lead-1", repo: "acme/other", task: "First task on acme/other" } }];
			}
			return undefined;
		});
		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");
		const coId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "co-repo-grant")!.id;
		await waitUntil(() => isIdle(host.harness, coId), Boolean);

		// First coId request for acme/other is held on a grant item
		const grantItems = (await openAttentionItems(host.harness, host.storage)).filter((i) => i.kind === "grant" && i.orchestratorId === coId);
		expect(grantItems).toHaveLength(1);
		expect(await pressItem(host, grantItems[0]!.actionHash, "allow")).toBe("sent");
		const coLead1Id = fake.startCalls.find((c) => c.task.includes("First task on acme/other"))!.childId;

		// On co-lead-1's stop turn in coId, coId starts a second lead for acme/other WITHOUT an engineer press
		let coStartedSecond = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!coStartedSecond && last?.role === "user" && messageText(last).includes(`<team-lead-data childId="${coLead1Id}">`)) {
				coStartedSecond = true;
				return [{ name: "start_team_lead", args: { name: "co-lead-2", repo: "acme/other", task: "Second task on acme/other" } }];
			}
			return undefined;
		});
		await fake.stop(`leaf-${coLead1Id}-1`, coLead1Id);
		await waitUntil(() => isIdle(host.harness, coId), Boolean);

		const coLead2 = fake.startCalls.find((c) => c.task.includes("Second task on acme/other"));
		expect(coLead2, "second team lead of coId should get acme/other from coId's goal repo grant without a press").toBeDefined();
		expect((await teamLeadRecord(host.harness, coLead2!.childId))?.orchestratorId).toBe(coId);

		// Chief's own goal (even from a stop of chief-base on chief's entry 1 Goal) STILL requires a press for acme/other!
		let chiefTriedOther = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!chiefTriedOther && last?.role === "user" && messageText(last).includes(`<team-lead-data childId="${chiefLeadId}">`)) {
				chiefTriedOther = true;
				return [{ name: "start_team_lead", args: { name: "chief-other", repo: "acme/other", task: "Chief task on acme/other" } }];
			}
			return undefined;
		});
		await fake.stop(`leaf-${chiefLeadId}-1`, chiefLeadId);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);

		expect(fake.startCalls.some((c) => c.task.includes("Chief task on acme/other"))).toBe(false);
		const chiefGrantItems = (await openAttentionItems(host.harness, host.storage)).filter((i) => i.kind === "grant" && i.orchestratorId === host.orchestratorId);
		expect(chiefGrantItems).toHaveLength(1);
	});
});

describe("1b. C1 completeness (Attempt 2): exact route secrets, no chief-to-co leak, later non-engineer turns", { timeout: TIMEOUT }, () => {
	it("passes ONLY the card's secrets (plus GITHUB_PERSONAL_ACCESS_TOKEN when repo_access maps it) to route.start with no extra vault names", async () => {
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, "version: 1\nrepo_access:\n  acme/app: [GITHUB_PERSONAL_ACCESS_TOKEN]\n");
		const { host, fake, model } = await openScene({ configFile });

		await callOn(host.harness, host.orchestratorId, [
			{
				name: "propose_orchestrator",
				args: {
					name: "co-exact-secrets",
					goal: "Check exact secrets",
					repo: "acme/app",
					secrets: ["NPM_TOKEN"],
					orchestratorModel: SCRIPTED_MODEL,
					teamLeadModel: SCRIPTED_MODEL,
				},
			},
			{
				name: "propose_orchestrator",
				args: {
					name: "co-no-repo",
					goal: "Check card without repo",
					secrets: ["NPM_TOKEN"],
					orchestratorModel: SCRIPTED_MODEL,
					teamLeadModel: SCRIPTED_MODEL,
				},
			},
		]);
		const state = (await webPageState(host, storeFile)) as { startCards: Array<StartCard & { hash: string }> };
		const repoCard = state.startCards.find((c) => c.name === "co-exact-secrets")!;
		const plainCard = state.startCards.find((c) => c.name === "co-no-repo")!;

		let repoStarted = false;
		let plainStarted = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			const text = messageText(last);
			if (!repoStarted && last?.role === "user" && text.includes("Goal: Check exact secrets")) {
				repoStarted = true;
				return [{ name: "start_team_lead", args: { name: "lead-with-repo", repo: "acme/app", task: "Work with secret:NPM_TOKEN" } }];
			}
			if (!plainStarted && last?.role === "user" && text.includes("Goal: Check card without repo")) {
				plainStarted = true;
				return [{ name: "start_team_lead", args: { name: "lead-no-repo", task: "Work with secret:NPM_TOKEN" } }];
			}
			return undefined;
		});

		expect(await confirmStartCard(host, { cardId: repoCard.cardId, hash: repoCard.hash, decision: "confirm" })).toBe("started");
		const coRepoId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "co-exact-secrets")!.id;
		await waitUntil(() => isIdle(host.harness, coRepoId), Boolean);

		expect(await confirmStartCard(host, { cardId: plainCard.cardId, hash: plainCard.hash, decision: "confirm" })).toBe("started");
		const coPlainId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "co-no-repo")!.id;
		await waitUntil(() => isIdle(host.harness, coPlainId), Boolean);

		expect(fake.startCalls).toHaveLength(2);
		expect(fake.startCalls[0]!.secrets?.toSorted()).toEqual(["GITHUB_PERSONAL_ACCESS_TOKEN", "NPM_TOKEN"]);
		expect(fake.startCalls[1]!.secrets).toEqual(["NPM_TOKEN"]);
		for (const call of fake.startCalls) {
			expect(call.secrets).not.toContain("STRIPE_KEY");
			expect(call.secrets).not.toContain("OTHER_KEY");
			expect(call.secrets).not.toContain("OTHER_TOKEN");
		}
	});

	it("does NOT leak a secret or repo granted to chief via chief's engineer message to a co-orchestrator", async () => {
		const configFile = join(dir, "priority.yaml");
		await writeFile(configFile, "version: 1\nrepo_access:\n  acme/other: [OTHER_TOKEN]\n  acme/app: [NPM_TOKEN]\n");
		const { host, fake, model } = await openScene({ configFile });

		// Engineer grants STRIPE_KEY and repo:acme/other to chief, and chief starts a team lead with them.
		let chiefStarted = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!chiefStarted && last?.role === "user" && messageText(last).includes("Goal: Chief secret work")) {
				chiefStarted = true;
				return [
					{ name: "start_team_lead", args: { name: "chief-secret-lead", repo: "acme/other", task: "Use secret:STRIPE_KEY" } },
				];
			}
			return undefined;
		});
		await admitHostInput(
			host.harness,
			host.orchestratorId,
			`${WEB_ANSWER_INTRO}: Goal: Chief secret work\nrepo:acme/other\nsecret:STRIPE_KEY`,
			"chief-grant-1",
			ENGINEER_ENTRY,
		);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);
		expect(fake.startCalls).toHaveLength(1);

		const coId = await proposeAndConfirm(host, {
			name: "co-no-leak",
			goal: "Isolated co goal",
			repo: "acme/app",
			secrets: ["NPM_TOKEN"],
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});

		const results = await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-try-chief-secret", repo: "acme/app", task: "Use secret:STRIPE_KEY" } },
			{ name: "start_team_lead", args: { name: "co-try-chief-repo", repo: "acme/other", task: "Use acme/other" } },
		]);

		expect(fake.startCalls).toHaveLength(1);
		expect(results.every(isRefused)).toBe(true);

		const grants = (await openAttentionItems(host.harness, host.storage)).filter((i) => i.kind === "grant" && i.orchestratorId === coId);
		expect(grants).toHaveLength(2);
		expect(grants.some((i) => i.text.includes("STRIPE_KEY"))).toBe(true);
		expect(grants.some((i) => i.text.includes("acme/other"))).toBe(true);
	});

	it("holds start_team_lead on a grant item owned by coId when requested on a later non-engineer turn (team lead stop, board wake, and tool result)", async () => {
		const clock = testClock();
		const { host, fake, model } = await openScene({ clock });

		await callOn(host.harness, host.orchestratorId, [
			{
				name: "propose_orchestrator",
				args: {
					name: "co-later-turns",
					goal: "Later non-engineer turn test",
					repo: "acme/app",
					secrets: ["NPM_TOKEN"],
					orchestratorModel: SCRIPTED_MODEL,
					teamLeadModel: SCRIPTED_MODEL,
				},
			},
		]);
		const state = (await webPageState(host, storeFile)) as { startCards: Array<StartCard & { hash: string }> };
		const card = state.startCards[0]!;

		// First turn (card start ENGINEER_ENTRY) starts co-lead-1 without using repo:acme/app so acme/app is not pre-approved as a goal repo.
		let initialStarted = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!initialStarted && last?.role === "user" && messageText(last).includes("Goal: Later non-engineer turn test")) {
				initialStarted = true;
				return [{ name: "start_team_lead", args: { name: "co-lead-1", task: "Initial setup" } }];
			}
			return undefined;
		});
		expect(await confirmStartCard(host, { cardId: card.cardId, hash: card.hash, decision: "confirm" })).toBe("started");
		const coId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "co-later-turns")!.id;
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		expect(fake.startCalls).toHaveLength(1);
		const coLead1Id = fake.startCalls[0]!.childId;

		// 1) Turn started by a team lead stop: requesting card secret NPM_TOKEN and un-pre-approved repo acme/other must open grant items owned by coId.
		let stopResponded = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!stopResponded && last?.role === "user" && messageText(last).includes(`<team-lead-data childId="${coLead1Id}">`)) {
				stopResponded = true;
				return [
					{ name: "start_team_lead", args: { name: "stop-card-secret", task: "Use secret:NPM_TOKEN" } },
					{ name: "start_team_lead", args: { name: "stop-unapproved-repo", repo: "acme/other", task: "Use acme/other" } },
				];
			}
			return undefined;
		});
		await fake.stop(`leaf-${coLead1Id}-1`, coLead1Id);
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		expect(fake.startCalls).toHaveLength(1);

		const afterStopGrants = (await openAttentionItems(host.harness, host.storage)).filter((i) => i.kind === "grant" && i.orchestratorId === coId);
		expect(afterStopGrants).toHaveLength(2);
		expect(afterStopGrants.some((i) => i.text.includes("NPM_TOKEN"))).toBe(true);
		expect(afterStopGrants.some((i) => i.text.includes("acme/other"))).toBe(true);

		// 2) Turn started by a board wake: requesting card secret NPM_TOKEN must open another grant item owned by coId.
		let wakeResponded = false;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (!wakeResponded && last?.role === "user" && messageText(last).includes("Board wake asking for secret")) {
				wakeResponded = true;
				return [{ name: "start_team_lead", args: { name: "wake-card-secret", task: "Run on wake with secret:NPM_TOKEN" } }];
			}
			return undefined;
		});
		const postRes = await fake.board().callBoard(coLead1Id, "wake-secret-1", {
			action: "post",
			new_channel_name: "findings",
			text: "Board wake asking for secret",
			agents_to_notify: ["/root"],
		});
		expect(postRes.ok, postRes.reason).toBe(true);
		clock.advance(5000);
		await waitUntil(
			() => openAttentionItems(host.harness, host.storage),
			(items) => items.filter((i) => i.kind === "grant" && i.orchestratorId === coId).length >= 3,
			5000,
		);
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		expect(fake.startCalls).toHaveLength(1);

		// 3) Turn started by a tool result inside a non-engineer turn: requesting card secret NPM_TOKEN opens another grant item owned by coId.
		let toolStep = 0;
		model.respondWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (toolStep === 0 && last?.role === "user" && messageText(last).includes("Non-engineer trigger for tool result")) {
				toolStep = 1;
				return [{ name: "session_transcript", args: { childId: coLead1Id } }];
			}
			return undefined;
		});
		model.respondOnToolResult((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (toolStep === 1 && last?.role === "toolResult" && (last as { toolName?: string }).toolName === "session_transcript") {
				toolStep = 2;
				return [{ name: "start_team_lead", args: { name: "toolresult-card-secret", task: "From tool result use secret:NPM_TOKEN" } }];
			}
			return undefined;
		});
		await admitHostInput(host.harness, coId, "Non-engineer trigger for tool result", "non-eng-tool-result-1");
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		expect(fake.startCalls).toHaveLength(1);

		const allGrants = (await openAttentionItems(host.harness, host.storage)).filter((i) => i.kind === "grant" && i.orchestratorId === coId);
		expect(allGrants).toHaveLength(4);
		expect(allGrants.every((i) => i.orchestratorId === coId)).toBe(true);
	});
});

describe("2b. C2 completeness (Attempt 2): co-to-co cross-orchestrator tool isolation", { timeout: TIMEOUT }, () => {
	it("refuses steer_team_lead, take_down_team_lead, session_transcript, restart_team_lead, and inspect_workspace across alpha <-> beta (by name and by childId)", async () => {
		const { host, fake } = await openScene();

		const alphaId = await proposeAndConfirm(host, {
			name: "alpha",
			goal: "Alpha goal",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		const betaId = await proposeAndConfirm(host, {
			name: "beta",
			goal: "Beta goal",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});

		const alphaStart = await callOn(host.harness, alphaId, [
			{ name: "start_team_lead", args: { name: "alpha-lead", task: "Alpha work" } },
		]);
		expect(alphaStart[0]?.isError).toBe(false);
		const alphaLeadId = fake.startCalls[0]!.childId;

		const betaStart = await callOn(host.harness, betaId, [
			{ name: "start_team_lead", args: { name: "beta-lead", task: "Beta work" } },
		]);
		expect(betaStart[0]?.isError).toBe(false);
		const betaLeadId = fake.startCalls[1]!.childId;

		// alpha targeting beta-lead (by name and by childId) MUST BE REFUSED
		const alphaByName = [
			{ name: "steer_team_lead", args: { childId: "beta-lead", text: "Hijack beta by name" } },
			{ name: "take_down_team_lead", args: { childId: "beta-lead" } },
			{ name: "session_transcript", args: { childId: "beta-lead" } },
			{ name: "restart_team_lead", args: { childId: "beta-lead" } },
			{ name: "inspect_workspace", args: { childId: "beta-lead", question: "Foreign workspace?" } },
		];
		const alphaById = [
			{ name: "steer_team_lead", args: { childId: betaLeadId, text: "Hijack beta by id" } },
			{ name: "take_down_team_lead", args: { childId: betaLeadId } },
			{ name: "session_transcript", args: { childId: betaLeadId } },
			{ name: "restart_team_lead", args: { childId: betaLeadId } },
			{ name: "inspect_workspace", args: { childId: betaLeadId, question: "Foreign workspace by id?" } },
		];
		for (const res of await callOn(host.harness, alphaId, alphaByName)) {
			expect(isRefused(res), `expected alpha ${res.toolName} on beta-lead by name to be refused, got: ${res.text}`).toBe(true);
			expect(res.text).not.toContain(betaLeadId);
			expect(res.text).not.toContain("Work done by");
			expect(res.text).not.toContain("Digest for");
		}
		for (const res of await callOn(host.harness, alphaId, alphaById)) {
			expect(isRefused(res), `expected alpha ${res.toolName} on beta-lead by id to be refused, got: ${res.text}`).toBe(true);
			expect(res.text).not.toContain("beta-lead");
			expect(res.text).not.toContain("Work done by");
			expect(res.text).not.toContain("Digest for");
		}

		// beta targeting alpha-lead (by name and by childId) MUST BE REFUSED
		const betaByName = [
			{ name: "steer_team_lead", args: { childId: "alpha-lead", text: "Hijack alpha by name" } },
			{ name: "take_down_team_lead", args: { childId: "alpha-lead" } },
			{ name: "session_transcript", args: { childId: "alpha-lead" } },
			{ name: "restart_team_lead", args: { childId: "alpha-lead" } },
			{ name: "inspect_workspace", args: { childId: "alpha-lead", question: "Foreign workspace?" } },
		];
		const betaById = [
			{ name: "steer_team_lead", args: { childId: alphaLeadId, text: "Hijack alpha by id" } },
			{ name: "take_down_team_lead", args: { childId: alphaLeadId } },
			{ name: "session_transcript", args: { childId: alphaLeadId } },
			{ name: "restart_team_lead", args: { childId: alphaLeadId } },
			{ name: "inspect_workspace", args: { childId: alphaLeadId, question: "Foreign workspace by id?" } },
		];
		for (const res of await callOn(host.harness, betaId, betaByName)) {
			expect(isRefused(res), `expected beta ${res.toolName} on alpha-lead by name to be refused, got: ${res.text}`).toBe(true);
			expect(res.text).not.toContain(alphaLeadId);
			expect(res.text).not.toContain("Work done by");
			expect(res.text).not.toContain("Digest for");
		}
		for (const res of await callOn(host.harness, betaId, betaById)) {
			expect(isRefused(res), `expected beta ${res.toolName} on alpha-lead by id to be refused, got: ${res.text}`).toBe(true);
			expect(res.text).not.toContain("alpha-lead");
			expect(res.text).not.toContain("Work done by");
			expect(res.text).not.toContain("Digest for");
		}

		// Fake route untouched; beta-lead stays intact and beta can operate on it.
		expect(fake.steered).toEqual([]);
		expect(fake.stopped).toEqual([]);
		expect(fake.restarted).toEqual([]);
		expect(host.teamLeads().some((l) => l.childId === betaLeadId)).toBe(true);

		const betaOwn = await callOn(host.harness, betaId, [
			{ name: "session_transcript", args: { childId: "beta-lead" } },
			{ name: "steer_team_lead", args: { childId: "beta-lead", text: "Beta own steer" } },
		]);
		expect(betaOwn[0]?.isError).toBe(false);
		expect(betaOwn[0]?.text).toContain(betaLeadId);
		expect(betaOwn[1]?.isError).toBe(false);
		expect(fake.steered).toEqual([{ childId: betaLeadId, text: expect.stringContaining("Beta own steer") }]);
	});
});

describe("3b. C3 completeness (Attempt 2): Escalate routing and interrupted SeatCalls routing", { timeout: TIMEOUT }, () => {
	it("opens Escalate: from a co-orchestrator with orchestratorId === coId and pressing dismiss tells coId, NOT chief", async () => {
		const { host, fake, model } = await openScene();

		const coId = await proposeAndConfirm(host, {
			name: "co-escalate-dismiss",
			goal: "Escalation dismiss routing test",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Ask question" } },
		]);
		const coLeadId = fake.startCalls[0]!.childId;

		model.respondTextWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (last?.role === "user" && messageText(last).includes(`<team-lead-data childId="${coLeadId}">`)) {
				return "Escalate: which deployment target should co-lead use?";
			}
			return undefined;
		});

		await fake.stop(`leaf-${coLeadId}-1`, coLeadId);
		const askItem = await waitUntil(
			async () => (await openAttentionItems(host.harness, host.storage)).find((i) => i.kind === "question"),
			(found) => found !== undefined,
			5000,
		);
		expect(askItem!.orchestratorId).toBe(coId);
		expect(askItem!.childId).toBe(coLeadId);

		const chiefBefore = await textsOf(host.harness, host.orchestratorId, "user");
		expect(await pressItem(host, askItem!.actionHash, "deny")).toBe("denied");
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);

		const coUsers = await textsOf(host.harness, coId, "user");
		expect(coUsers.some((t) => t.includes(`attention item #${askItem!.number}`))).toBe(true);
		expect(await textsOf(host.harness, host.orchestratorId, "user")).toEqual(chiefBefore);
	});

	it("routes POST /api/answer for a co-orchestrator's Escalate: question item to coId, NOT chief", async () => {
		const { host, fake, model } = await openScene();
		const gateway = await serveWebPage({ host, storeFile, token: "escalate-token", port: 0 });
		openClosers.push(() => gateway.close());

		const coId = await proposeAndConfirm(host, {
			name: "co-escalate-answer",
			goal: "Escalation answer routing test",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Ask question" } },
		]);
		const coLeadId = fake.startCalls[0]!.childId;

		model.respondTextWith((messages) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			if (last?.role === "user" && messageText(last).includes(`<team-lead-data childId="${coLeadId}">`)) {
				return "Escalate: which region should co-lead deploy to?";
			}
			return undefined;
		});

		await fake.stop(`leaf-${coLeadId}-1`, coLeadId);
		const askItem = await waitUntil(
			async () => (await openAttentionItems(host.harness, host.storage)).find((i) => i.kind === "question"),
			(found) => found !== undefined,
			5000,
		);
		expect(askItem!.orchestratorId).toBe(coId);
		expect(askItem!.childId).toBe(coLeadId);

		const chiefBeforeAnswer = await textsOf(host.harness, host.orchestratorId, "user");
		const answerRes = await fetch(`${gateway.url}api/answer`, {
			method: "POST",
			headers: { "content-type": "application/json", authorization: "Bearer escalate-token" },
			body: JSON.stringify({
				text: "Deploy to us-west-2",
				requestId: "ans-co-esc-1",
				childId: coLeadId,
				itemNumber: askItem!.number,
			}),
		});
		expect(answerRes.status).toBe(200);
		await waitUntil(() => isIdle(host.harness, coId), Boolean);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean);

		const coUsersAfterAnswer = await textsOf(host.harness, coId, "user");
		const chiefAfterAnswer = await textsOf(host.harness, host.orchestratorId, "user");
		expect(coUsersAfterAnswer.some((t) => t.includes("Deploy to us-west-2"))).toBe(true);
		expect(chiefAfterAnswer).toEqual(chiefBeforeAnswer);
	});

	it("delivers <board-pending> for an interrupted SeatCalls board call of coId's team lead to coId on host reopen, NOT chief", async () => {
		const scene1 = await openScene();
		const coId = await proposeAndConfirm(scene1.host, {
			name: "co-pending-call",
			goal: "Interrupted call routing test",
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(scene1.host.harness, coId, [
			{ name: "start_team_lead", args: { name: "co-lead", task: "Board task" } },
		]);
		const coLeadId = scene1.fake.startCalls[0]!.childId;

		const calls = seatCallStore(scene1.host.harness);
		await calls.add(coLeadId, "req-co-interrupt-1", { action: "reply", thread_id: "thread-co-1", text: "Need check" });
		expect(await calls.start("req-co-interrupt-1")).toBe(true);

		await scene1.host.harness.close(context);
		openHarnesses.pop();

		const scene2 = await openScene();
		const coUsers = await waitUntil(
			() => textsOf(scene2.host.harness, coId, "user"),
			(texts) => texts.some((t) => t.includes(`<board-pending lead="${coLeadId}">`)),
			5000,
		);
		await waitUntil(() => isIdle(scene2.host.harness, coId), Boolean);
		await waitUntil(() => isIdle(scene2.host.harness, scene2.host.orchestratorId), Boolean);

		expect(coUsers.some((t) => t.includes(`<board-pending lead="${coLeadId}">`) && t.includes("req-co-interrupt-1"))).toBe(true);
		const chiefUsers = await textsOf(scene2.host.harness, scene2.host.orchestratorId, "user");
		expect(chiefUsers.some((t) => t.includes("<board-pending"))).toBe(false);
		expect(chiefUsers.some((t) => t.includes("req-co-interrupt-1"))).toBe(false);
	});
});

describe("5. C5 completeness (Attempt 2): webPageState and rendered page DOM show chief and alpha owner labels", { timeout: TIMEOUT }, () => {
	it("shows 'chief' on chief's lead row & item and 'alpha' on alpha's lead row & grant item in webPageState and rendered FakeDocument DOM", async () => {
		const { host, fake } = await openScene({ policy: askPolicySource() });

		// Chief starts chief-lead and opens a held steer item on chief-lead
		await callOn(host.harness, host.orchestratorId, [
			{ name: "start_team_lead", args: { name: "chief-lead", task: "Chief DOM work" } },
		]);
		const chiefLeadId = fake.startCalls[0]!.childId;
		await callOn(host.harness, host.orchestratorId, [
			{ name: "steer_team_lead", args: { childId: chiefLeadId, text: "Chief held steer for DOM" } },
		]);

		// Co-orchestrator alpha starts alpha-lead and opens a grant item for STRIPE_KEY
		const alphaId = await proposeAndConfirm(host, {
			name: "alpha",
			goal: "Alpha DOM goal",
			repo: "acme/app",
			secrets: ["NPM_TOKEN"],
			orchestratorModel: SCRIPTED_MODEL,
			teamLeadModel: SCRIPTED_MODEL,
		});
		await callOn(host.harness, alphaId, [
			{ name: "start_team_lead", args: { name: "alpha-lead", task: "Alpha DOM work" } },
		]);
		const alphaLeadId = fake.startCalls[1]!.childId;
		await callOn(host.harness, alphaId, [
			{ name: "start_team_lead", args: { name: "alpha-held", repo: "acme/app", task: "Use secret:STRIPE_KEY" } },
		]);

		const state = await webPageState(host, storeFile);
		const chiefLeadState = state.teamLeads.find((l) => l.id === chiefLeadId);
		const alphaLeadState = state.teamLeads.find((l) => l.id === alphaLeadId);
		expect(chiefLeadState?.owner).toBe("chief");
		expect(alphaLeadState?.owner).toBe("alpha");

		const chiefItemState = state.attention.find((i) => i.childId === chiefLeadId);
		const alphaGrantState = state.attention.find((i) => i.kind === "grant" && i.text.includes("STRIPE_KEY"));
		expect(chiefItemState?.owner).toBe("chief");
		expect(alphaGrantState?.owner).toBe("alpha");

		// Render real page_view.js (lead_row.js + digest_pane.js) against FakeDocument
		const pageDir = join(import.meta.dirname, "..", "engineer_channels", "web_page");
		const allIds = [...idsOf(readFileSync(join(pageDir, "index.html"), "utf8"))];
		vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
		const doc = new FakeDocument(allIds);
		(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
		const noop = () => {};
		doc.addEventListener = noop as typeof doc.addEventListener;
		const location = { hash: "", pathname: "/", reload() {} };
		const storage = (initial: Record<string, string> = {}) => {
			const items = new Map(Object.entries(initial));
			return {
				getItem: (key: string) => items.get(key) ?? null,
				setItem: (key: string, value: string) => void items.set(key, value),
				removeItem: (key: string) => void items.delete(key),
			};
		};
		stubGlobal("document", doc);
		stubGlobal("location", location);
		stubGlobal("history", { replaceState: (_d: unknown, _t: string, url: string) => { location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : ""; } });
		stubGlobal("sessionStorage", storage({ "priority.pageToken": "dom-token" }));
		stubGlobal("localStorage", storage());
		stubGlobal("addEventListener", noop);
		stubGlobal("window", { addEventListener: noop });
		stubGlobal("fetch", async (path: string) => ({ ok: path === "/api/state", status: 200, json: async () => state as unknown as WebPageState }));

		vi.resetModules();
		await import("../engineer_channels/web_page/page_view.js");
		for (let round = 0; round < 3; round++) {
			for (let turn = 0; turn < 10; turn++) await Promise.resolve();
			const { promise, resolve } = Promise.withResolvers<void>();
			setImmediate(resolve);
			await promise;
		}

		const leadRows = (doc.getElementById("lead-list") as FakeElement).querySelectorAll("button.lead");
		expect(leadRows).toHaveLength(2);
		const chiefRow = leadRows.find((r) => r.textContent.includes(chiefLeadId));
		const alphaRow = leadRows.find((r) => r.textContent.includes(alphaLeadId));
		expect(chiefRow).toBeDefined();
		expect(alphaRow).toBeDefined();
		expect(chiefRow!.textContent).toContain("chief");
		expect(chiefRow!.textContent).not.toContain("alpha");
		expect(alphaRow!.textContent).toContain("alpha");
		expect(alphaRow!.textContent).not.toContain("chief");

		const itemCards = (doc.getElementById("items") as FakeElement).querySelectorAll(".item");
		expect(itemCards).toHaveLength(2);
		const chiefCard = itemCards.find((c) => c.textContent.includes("Chief held steer for DOM"));
		const alphaCard = itemCards.find((c) => c.textContent.includes("STRIPE_KEY"));
		expect(chiefCard).toBeDefined();
		expect(alphaCard).toBeDefined();
		expect(chiefCard!.textContent).toContain("chief");
		expect(chiefCard!.textContent).not.toContain("alpha");
		expect(alphaCard!.textContent).toContain("alpha");
		expect(alphaCard!.textContent).not.toContain("chief");
	});
});
