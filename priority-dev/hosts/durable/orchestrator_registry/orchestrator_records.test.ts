import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { type ConversationId, createRegistry, defineDocFamily, defineExtension, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createBoard } from "@howaboua/pi-durable-board";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type AttentionItem, findAttention, openAttentionItems } from "../attention_notification/attention_item.ts";
import type { BoardSteer } from "../board_wake/lead_steers/send_lead_steer.ts";
import { WakeOutbox } from "../board_wake/wake_outbox.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { modelRef } from "../conversation_host/orchestrator_model.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { findHeldStart, type HeldStart, holdStart } from "../goal_delivery/held_start.ts";
import { findStart, startTeamLeadTool, TEAM_LEAD_START_KIND } from "../goal_delivery/start_team_lead_tool.ts";
import { boardPostTool } from "../orchestrator_board/board_post_tool.ts";
import { type HeldPost, HeldPosts, holdPost } from "../orchestrator_board/held_post.ts";
import { steerTool } from "../steer_delivery/steer_tool.ts";
import type { StartedProcess, TeamLeadRecord } from "../stop_delivery/team_lead_route.ts";
import { leadAddresses } from "../team_lead_board/seat.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import { teamLeadMemory } from "../team_lead_oversight/team_lead_memory.ts";
import { saveTeamLeadRecord, teamLeadRecord } from "../team_lead_registry/team_lead_records.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { FakeDocument, type FakeElement } from "../test_support/fake_page_document.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { corePolicyData, editByHand, loadOpenPolicySource } from "../test_support/policy_source_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { loadReplyAskGate, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { idsOf, type WebPageState } from "../test_support/web_channel_modules.ts";
import { findHeldSteer } from "../waiting_lead/held_steer.ts";

// Slice 1 of chief-orchestrator/C1: "Each team lead and item names its owner".
// Tests ownerOf, openOrchestrators, old-store compatibility across owned records, and "chief" owner labels on webPageState & page DOM.

const NOW = 1_700_000_000_000;
const PAGE_DIR = join(import.meta.dirname, "..", "engineer_channels", "web_page");
const ALL_IDS = [...idsOf(readFileSync(join(PAGE_DIR, "index.html"), "utf8"))];
const RECORDS_SPECIFIER = "./orchestrator_records.ts";

type Owned = { orchestratorId?: string };
type OrchestratorRecordsModule = {
	ownerOf(record: Owned, chiefId: string): string;
	openOrchestrators(harness: Harness, chiefId: string): Promise<{ id: string; name: string }[]>;
};

async function loadRecordsModule(): Promise<OrchestratorRecordsModule> {
	// Variable specifier keeps a missing module a failing assertion rather than a collection/import crash.
	const mod = (await import(/* @vite-ignore */ RECORDS_SPECIFIER).catch(() => null)) as Partial<OrchestratorRecordsModule> | null;
	expect(mod, "orchestrator_registry/orchestrator_records.ts must exist").not.toBeNull();
	expect(typeof mod!.ownerOf, "orchestrator_records.ts must export ownerOf").toBe("function");
	expect(typeof mod!.openOrchestrators, "orchestrator_records.ts must export openOrchestrators").toBe("function");
	return mod as OrchestratorRecordsModule;
}

const OldAttentionItems = defineDocFamily<AttentionItem, AttentionItem>({
	kind: "priority.attention_item",
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

const OldHeldSteers = defineDocFamily<BoardSteer, BoardSteer>({
	kind: "priority.held_board_steer",
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

const OldHeldStarts = defineDocFamily<HeldStart, HeldStart>({
	kind: "priority.held_start",
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

let dir: string;
let storeFile: string;
const openHarnesses: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "orchestrator-records-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of openHarnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openFreshHarness(file = storeFile) {
	const storage = await openNodeSqliteStorage(file);
	const harness = await Harness.open(storage, { models: createModels(), registry: createRegistry() }, BACKGROUND_CONTEXT);
	openHarnesses.push(harness);
	return { harness, storage };
}

describe("ownerOf and openOrchestrators", () => {
	it("returns record.orchestratorId when set, and chiefId when orchestratorId is absent or undefined", async () => {
		const { ownerOf } = await loadRecordsModule();
		expect(ownerOf({ orchestratorId: "2" }, "1")).toBe("2");
		expect(ownerOf({ orchestratorId: "co-alpha" }, "root")).toBe("co-alpha");
		expect(ownerOf({ orchestratorId: undefined }, "1")).toBe("1");
		expect(ownerOf({}, "1")).toBe("1");
	});

	it("openOrchestrators returns [{ id: chiefId, name: 'chief' }] on a store with no co-orchestrators", async () => {
		const { openOrchestrators } = await loadRecordsModule();
		const { harness } = await openFreshHarness();
		expect(await openOrchestrators(harness, "1")).toEqual([{ id: "1", name: "chief" }]);
	});

	it("exports ORCHESTRATOR_RECORD_KIND as 'priority.orchestrators'", async () => {
		const mod = (await import(/* @vite-ignore */ RECORDS_SPECIFIER)) as { ORCHESTRATOR_RECORD_KIND?: string };
		expect(mod.ORCHESTRATOR_RECORD_KIND).toBe("priority.orchestrators");
	});
});

describe("old-store backward compatibility for owned records", () => {
	it("defaults absent orchestratorId to chiefId across TeamLeadRecord, StartedProcess, AttentionItem, HeldPost, HeldSteer, and HeldStart", async () => {
		const { ownerOf } = await loadRecordsModule();
		const chiefId = "1";

		// Seed an old-format store lacking orchestratorId on every record type.
		{
			const { harness } = await openFreshHarness();
			await saveTeamLeadRecord(harness, {
				childId: "team-lead-old",
				task: "Fix the reader queue",
				sessionFile: TEAM_LEAD_FILE,
				secrets: [],
				startedAt: NOW,
				grantRule: 1,
			});
			await holdPost(harness, "hash-post-old", { action: "post", text: "Hello board." }, async () => false);
			await harness.commit(async (tx) => {
				await tx.doc(OldAttentionItems, "hash-item-old", {
					childId: "team-lead-old",
					level: "N1",
					verdict: "ASK",
					ruleId: "no-match",
					actionHash: "hash-item-old",
					readingHash: "reading-old",
					text: "Run the tests.",
					reason: "No rule matched.",
					number: 1,
					time: NOW,
				});
				await tx.doc(OldHeldSteers, "hash-steer-old", {
					childId: "team-lead-old",
					threadId: "thread-1",
					lastMessageId: "msg-1",
					text: "Read board thread thread-1",
				});
				await tx.doc(OldHeldStarts, "hash-start-old", {
					actionHash: "hash-start-old",
					task: "Fix secret:API_TOKEN",
					name: "fixer",
					secrets: ["API_TOKEN"],
					repo: null,
					callKey: "call-old",
					number: 2,
					state: "held",
				});
			}, BACKGROUND_CONTEXT);
			await harness.close(context);
			openHarnesses.pop();
		}

		// Reopen the store and read every record back through the host readers.
		const { harness } = await openFreshHarness();
		const lead = await teamLeadRecord(harness, "team-lead-old");
		const item = await findAttention(harness, "hash-item-old");
		const post = await harness.snapshot(HeldPosts, "hash-post-old", BACKGROUND_CONTEXT);
		const steer = await findHeldSteer(harness, "hash-steer-old");
		const start = await findHeldStart(harness, "hash-start-old");

		expect(lead).toBeDefined();
		expect(item).toBeDefined();
		expect(post).toBeDefined();
		expect(steer).toBeDefined();
		expect(start).toBeDefined();

		expect(ownerOf(lead!, chiefId)).toBe(chiefId);
		expect(ownerOf(item!, chiefId)).toBe(chiefId);
		expect(ownerOf(post!, chiefId)).toBe(chiefId);
		expect(ownerOf(steer!, chiefId)).toBe(chiefId);
		expect(ownerOf(start!, chiefId)).toBe(chiefId);

		// All owned record types also support an explicit orchestratorId.
		const ownedLead: TeamLeadRecord = { ...lead!, orchestratorId: "2" };
		const ownedProcess: StartedProcess = { childId: "team-lead-2", sessionFile: TEAM_LEAD_FILE, orchestratorId: "2" };
		const ownedItem: AttentionItem = { ...item!, orchestratorId: "2" };
		const ownedPost: HeldPost = { ...post!, orchestratorId: "2" };
		const ownedSteer: BoardSteer = { ...steer!, orchestratorId: "2" };
		const ownedStart: HeldStart = { ...start!, orchestratorId: "2" };

		for (const owned of [ownedLead, ownedProcess, ownedItem, ownedPost, ownedSteer, ownedStart]) {
			expect(ownerOf(owned, chiefId)).toBe("2");
		}
	});

	it("reopens an old store with an unowned WakeEntry and AttentionItem, drains the wake to chiefId, resolves the old item, and shows mixed old + new leads with owner 'chief'", async () => {
		// Seed an old store with TeamLeadRecord, AttentionItem, WakeEntry, HeldPost, and HeldSteer lacking orchestratorId.
		{
			const { harness } = await openFreshHarness();
			await saveTeamLeadRecord(harness, {
				childId: "team-lead-old",
				task: "Fix the reader queue",
				sessionFile: TEAM_LEAD_FILE,
				secrets: [],
				startedAt: NOW - 20_000,
				grantRule: 1,
			});
			await holdPost(harness, "hash-post-old", { action: "post", text: "Hello board." }, async () => false);
			await harness.commit(async (tx) => {
				await tx.doc(OldAttentionItems, "hash-item-old", {
					childId: "team-lead-old",
					level: "N1",
					verdict: "ASK",
					ruleId: "no-match",
					actionHash: "hash-item-old",
					readingHash: "reading-old",
					text: "Run the unit tests.",
					reason: "No rule matched.",
					number: 1,
					time: NOW - 10_000,
				});
				await tx.doc(OldHeldSteers, "hash-steer-old", {
					childId: "team-lead-old",
					threadId: "thread-1",
					lastMessageId: "msg-1",
					text: "Read board thread thread-1",
				});
				(await tx.doc(WakeOutbox)).entries["msg-old-1"] = {
					id: "msg-old-1",
					thread: "thread-old-1",
					author: "team-lead-old",
					notify: ["/root"],
					text: "Old board wake for chief",
					at: NOW - 10_000,
				};
			}, BACKGROUND_CONTEXT);
			await harness.close(context);
			openHarnesses.pop();
		}

		// Reopen the oversight host on the old store.
		const startOversightHost = await loadStartOversightHost();
		const model = scriptedModel();
		const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
		const { port } = fakeProcessPort(files, {});
		const fake = fakeRoute();
		const notifications = await fakeNotifier(storeFile);
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: model.models,
			route: fake.route,
			ports: port,
			notifier: notifications.notifier,
			now: () => NOW,
		});
		openHarnesses.push(host.harness);

		// Verify the old WakeEntry drains to chief's conversation.
		const chiefTexts = await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "user"),
			(texts) => texts.some((t) => t.includes("Old board wake for chief")),
		);
		expect(chiefTexts.some((t) => t.includes("Old board wake for chief"))).toBe(true);
		const drainedOutbox = await host.harness.snapshot(WakeOutbox, BACKGROUND_CONTEXT);
		expect(Object.keys(drainedOutbox?.entries ?? {})).toEqual([]);

		// Verify the old AttentionItem can be pressed and routes its notification to chief's conversation.
		const outcome = await pressItem(host as never, "hash-item-old", "allow");
		expect(outcome).toBe("sent");
		expect(fake.steered).toContainEqual({ childId: "team-lead-old", text: "Run the unit tests." });
		expect(await findAttention(host.harness, "hash-item-old")).toBeUndefined();
		const afterPressTexts = await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "user"),
			(texts) => texts.some((t) => t.includes("allowed attention item #1")),
		);
		expect(afterPressTexts.some((t) => t.includes("allowed attention item #1"))).toBe(true);

		// Start a new team lead alongside the old adopted one and verify webPageState reports owner "chief" for both.
		await host.startTeamLead("Start a fresh chief lead");
		const state = await webPageState(host, storeFile);
		expect(state.teamLeads.map((l) => l.id)).toEqual(expect.arrayContaining(["team-lead-old", "team-lead-7"]));
		for (const lead of state.teamLeads) {
			expect(lead.owner).toBe("chief");
		}
	});
});

describe("non-chief conversation creates all 7 owned record types with its orchestratorId", () => {
	function callModel() {
		const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
		const models = createModels();
		models.setProvider(faux.provider);
		const router: FauxResponseFactory = async ({ messages }) => {
			const last = [...messages].reverse().find((m) => m.role !== "system");
			const text = messageText(last);
			if (last?.role === "user" && text.startsWith("CALL ")) {
				const { name, args } = JSON.parse(text.slice(5)) as { name: string; args: Record<string, unknown> };
				return fauxAssistantMessage(fauxToolCall(name, args), { stopReason: "toolUse" });
			}
			return fauxAssistantMessage(fauxText("Done."));
		};
		faux.setResponses(Array.from({ length: 100 }, () => router));
		return models;
	}

	async function openCoOrchToolScene() {
		const storage = await openNodeSqliteStorage(storeFile);
		const models = callModel();
		const plainBoard = createBoard({ summary: false });
		const memory = teamLeadMemory();
		memory.refs.set("team-lead-co", { route: "R2a", sessionFile: TEAM_LEAD_FILE });
		memory.names.set("team-lead-co", "fixer");
		memory.started.set("team-lead-co", { childId: "team-lead-co", task: "Fix queue", startedAt: NOW });

		const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, {});
		const notifications = await fakeNotifier(storeFile);
		const replyAskGate = await loadReplyAskGate();

		let harness!: Harness;
		const startTool = startTeamLeadTool({
			start: async () => ({ childId: "team-lead-started", name: "alpha", address: "/root/alpha" }),
			lead: async (childId) => ({ childId, name: "alpha", address: "/root/alpha" }),
			harness: () => harness,
			now: () => NOW,
		});
		const postTool = boardPostTool({
			board: plainBoard,
			gate: () => ({ verdict: "ASK", ruleId: "no-match", actionHash: "hash-co-post", readingHash: "" }),
			harness: () => harness,
			state: memory.state,
			notifier: notifications.notifier,
			now: () => NOW,
			redact: (t) => t,
		});
		const steer = steerTool({
			decider: undefined,
			gate: replyAskGate,
			memory,
			codingHarness: piHarness,
			ports: port,
			steering: { steer: async () => "queued" as const },
			restart: async () => {},
			harness: () => harness,
			notifier: notifications.notifier,
			now: () => NOW,
			observe: () => {},
		});

		const ext = defineExtension({ name: "co-orch-tools", tools: [startTool, postTool, steer] });
		const registry = createRegistry();
		registry.install(ext);
		harness = await Harness.open(storage, { models, registry }, BACKGROUND_CONTEXT);
		openHarnesses.push(harness);
		plainBoard.bind(harness, storage);
		harness.resume();

		const model = modelRef(SCRIPTED_MODEL);
		const root = await harness.root(BACKGROUND_CONTEXT, { agent: { model, extensions: [ext], instructions: "chief" } });
		const coConv = await harness.createConversation(
			{ ownership: { kind: "ownerless" }, agent: { model, extensions: [ext], instructions: "co-orchestrator" } },
			BACKGROUND_CONTEXT,
		);
		const coOrchId = String(coConv.id);
		expect(coOrchId).not.toBe(String(root.id));

		const callTool = async (name: string, args: Record<string, unknown>, requestId: string) => {
			const sub = await coConv.submit({ type: "input", content: `CALL ${JSON.stringify({ name, args })}`, requestId, whenBusy: "followUp" }, BACKGROUND_CONTEXT);
			const done = await sub.wait(BACKGROUND_CONTEXT);
			expect(done.status).toBe("done");
		};

		return { harness, storage, coOrchId, callTool };
	}

	it("persists non-chief orchestratorId on TeamLeadStart and HeldStart (+ grant AttentionItem)", async () => {
		const { harness, storage, coOrchId, callTool } = await openCoOrchToolScene();

		await callTool("start_team_lead", { name: "alpha", task: "Fix queue" }, "co-start-1");
		const startDocs = await storage.scanDocuments({ scope: { kind: "session" }, at: "current", kind: TEAM_LEAD_START_KIND }, 100, undefined, context);
		expect(startDocs.items).toHaveLength(1);
		const startRec = await findStart(harness, startDocs.items[0]!.key!);
		expect(startRec?.orchestratorId).toBe(coOrchId);

		const { held } = await holdStart(harness, {
			start: { task: "Deploy secret:API_TOKEN", name: "deployer", secrets: ["API_TOKEN"], repo: null, callKey: "co-call-held", orchestratorId: coOrchId },
			named: new Set(),
			from: undefined,
			now: () => NOW,
		});
		expect((await findHeldStart(harness, held.actionHash))?.orchestratorId).toBe(coOrchId);
		expect((await findAttention(harness, held.actionHash))?.orchestratorId).toBe(coOrchId);
	});

	it("persists non-chief orchestratorId on HeldPost and its non-grant AttentionItem from board_post_tool", async () => {
		const { harness, coOrchId, callTool } = await openCoOrchToolScene();

		await callTool("board_post", { action: "post", new_channel_name: "co-chan", text: "Post from co-orch" }, "co-post-1");
		const heldPost = await harness.snapshot(HeldPosts, "hash-co-post", BACKGROUND_CONTEXT);
		const heldPostItem = await findAttention(harness, "hash-co-post");
		expect(heldPost?.orchestratorId).toBe(coOrchId);
		expect(heldPostItem?.orchestratorId).toBe(coOrchId);
	});

	it("persists non-chief orchestratorId on non-grant AttentionItems from steer_tool (blocked ASK)", async () => {
		const { harness, storage, coOrchId, callTool } = await openCoOrchToolScene();

		await callTool("steer_team_lead", { childId: "team-lead-co", text: "Use the session store. Also run linter." }, "co-steer-1");
		const items = await openAttentionItems(harness, storage);
		const blockedSteerItem = items.find((item) => item.childId === "team-lead-co" && item.kind === undefined);
		expect(blockedSteerItem).toBeDefined();
		expect(blockedSteerItem?.orchestratorId).toBe(coOrchId);
	});

	it("persists non-chief orchestratorId on non-grant AttentionItems from steer_tool (Escalate -> open_ask)", async () => {
		const { harness, storage, coOrchId, callTool } = await openCoOrchToolScene();

		await callTool("steer_team_lead", { childId: "team-lead-co", text: "Escalate: which store keeps the marks?" }, "co-escalate-1");
		const items = await openAttentionItems(harness, storage);
		const questionItem = items.find((item) => item.kind === "question");
		expect(questionItem).toBeDefined();
		expect(questionItem?.orchestratorId).toBe(coOrchId);
	});

	async function openCoOrchHostScene(boardSteerVerdict: "ALLOW" | "ASK" = "ASK") {
		const core = corePolicyData();
		const policyFile = `${storeFile}.policy.json`;
		editByHand(policyFile, {
			...core,
			rules: [...core.rules.filter((r) => r.id !== "board-steer"), { id: "board-steer", kinds: ["board-steer"], verdict: boardSteerVerdict }],
		});
		const policy = (await loadOpenPolicySource())({ file: policyFile, defaultFile: policyFile, now: () => NOW, log: () => {} });

		const coOrchId = "2";
		{
			const { harness } = await openFreshHarness();
			await saveTeamLeadRecord(harness, {
				childId: "team-lead-co-1",
				task: "Co lead 1",
				sessionFile: TEAM_LEAD_FILE,
				secrets: [],
				startedAt: NOW - 2_000,
				grantRule: 1,
				orchestratorId: coOrchId,
			});
			await saveTeamLeadRecord(harness, {
				childId: "team-lead-co-2",
				task: "Co lead 2",
				sessionFile: TEAM_LEAD_FILE,
				secrets: [],
				startedAt: NOW - 1_000,
				grantRule: 1,
				orchestratorId: coOrchId,
			});
			await harness.close(context);
			openHarnesses.pop();
		}

		const startOversightHost = await loadStartOversightHost();
		const model = scriptedModel();
		const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, {});
		const fake = fakeRoute();
		let leadBoard: TeamLeadBoard | undefined;
		fake.route.onBoard = (board) => {
			leadBoard = board as TeamLeadBoard;
		};
		let startedCount = 0;
		const realStart = fake.route.start;
		fake.route.start = async (task, opts) => {
			const started = await realStart(task, opts);
			return { ...started, childId: `team-lead-grant-${++startedCount}` };
		};
		const notifications = await fakeNotifier(storeFile);
		const exitCallbacks: (() => unknown)[] = [];
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: model.models,
			route: fake.route,
			ports: port,
			notifier: notifications.notifier,
			policy,
			now: () => NOW,
			wake: {
				setTimer(run, ms) {
					if (ms === 0) {
						const timer = setTimeout(() => void run(), 0);
						return () => clearTimeout(timer);
					}
					return () => {};
				},
			},
			exitTimer(run) {
				exitCallbacks.push(run);
				return () => {};
			},
		} as never);
		openHarnesses.push(host.harness);
		return { host, fake, coOrchId, leadBoard: leadBoard!, exitCallbacks };
	}

	it("persists non-chief orchestratorId on WakeEntry from outboxTool", async () => {
		const { host, coOrchId, leadBoard } = await openCoOrchHostScene("ALLOW");
		await leadBoard.open("team-lead-co-1");

		await leadBoard.call("team-lead-co-1", {
			action: "post",
			new_channel_name: "co-board",
			text: "Wake for chief from co-orch lead",
			agents_to_notify: ["/root"],
		});

		const outbox = await host.harness.snapshot(WakeOutbox, BACKGROUND_CONTEXT);
		const wakeEntries = Object.values(outbox?.entries ?? {});
		expect(wakeEntries).toHaveLength(1);
		expect((wakeEntries[0] as { orchestratorId?: string }).orchestratorId).toBe(coOrchId);
	});

	it("persists non-chief orchestratorId on HeldSteer and its AttentionItem from leadSteers / askEngineer", async () => {
		const { host, coOrchId, leadBoard } = await openCoOrchHostScene("ASK");
		await leadBoard.open("team-lead-co-1");
		await leadBoard.open("team-lead-co-2");
		const addrs = await leadAddresses(host.harness);
		const co2Address = [...addrs.entries()].find(([, id]) => id === "team-lead-co-2")?.[0];
		expect(co2Address).toBeDefined();

		await leadBoard.call("team-lead-co-1", {
			action: "post",
			new_channel_name: "co-board",
			text: "Notify co-2",
			agents_to_notify: [co2Address!],
		});

		const itemsAfterPost = await waitUntil(
			() => openAttentionItems(host.harness, host.storage),
			(items) => items.some((item) => item.childId === "team-lead-co-2"),
		);
		const heldSteerItem = itemsAfterPost.find((item) => item.childId === "team-lead-co-2");
		expect(heldSteerItem).toBeDefined();
		const heldSteer = await findHeldSteer(host.harness, heldSteerItem!.actionHash);
		expect(heldSteer?.orchestratorId).toBe(coOrchId);
		expect(heldSteerItem?.orchestratorId).toBe(coOrchId);
	});

	it("persists non-chief orchestratorId on process-exit AttentionItem from processExits", async () => {
		const { host, fake, coOrchId, exitCallbacks } = await openCoOrchHostScene("ASK");

		await fake.exit("team-lead-co-1");
		expect(exitCallbacks).toHaveLength(1);
		await exitCallbacks[0]!();
		const itemsAfterExit = await openAttentionItems(host.harness, host.storage);
		const exitItem = itemsAfterExit.find((item) => item.kind === "process-exit" && item.childId === "team-lead-co-1");
		expect(exitItem).toBeDefined();
		expect(exitItem?.orchestratorId).toBe(coOrchId);
	});

	it("persists non-chief orchestratorId on TeamLeadRecord when started via grant press", async () => {
		const { host, coOrchId } = await openCoOrchHostScene("ASK");

		const { held } = await holdStart(host.harness, {
			start: { task: "Fix secret:API_TOKEN", name: "grant-fixer", secrets: ["API_TOKEN"], repo: null, callKey: "co-call-grant", orchestratorId: coOrchId },
			named: new Set(),
			from: undefined,
			now: () => NOW,
		});
		expect(await pressItem(host as never, held.actionHash, "allow")).toBe("sent");
		const grantedHeld = await findHeldStart(host.harness, held.actionHash);
		expect(grantedHeld?.childId).toBeDefined();
		const grantedLeadRecord = await teamLeadRecord(host.harness, grantedHeld!.childId!);
		expect(grantedLeadRecord?.orchestratorId).toBe(coOrchId);
	});
});

describe("webPageState and web page DOM show owner 'chief' even from an old store", () => {
	type Listener = (event: object) => void;
	const GLOBALS = ["document", "location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"] as const;
	const holder = globalThis as Record<string, unknown>;
	const saved = new Map<string, PropertyDescriptor | undefined>();

	function stub(name: (typeof GLOBALS)[number], value: unknown): void {
		if (!saved.has(name)) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
		Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
	}

	const storage = (initial: Record<string, string> = {}) => {
		const items = new Map(Object.entries(initial));
		return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
	};

	async function flush(): Promise<void> {
		for (let round = 0; round < 3; round++) {
			for (let turn = 0; turn < 10; turn++) await Promise.resolve();
			const { promise, resolve } = Promise.withResolvers<void>();
			setImmediate(resolve);
			await promise;
		}
	}

	afterEach(() => {
		vi.useRealTimers();
		vi.resetModules();
		for (const [name, descriptor] of saved) {
			if (descriptor === undefined) delete holder[name];
			else Object.defineProperty(globalThis, name, descriptor);
		}
		saved.clear();
	});

	const hasOwnerChief = (entry: Record<string, unknown>) =>
		Object.values(entry).some((val) => val === "chief" || (typeof val === "object" && val !== null && "name" in val && (val as { name?: unknown }).name === "chief"));

	it("includes owner 'chief' on every team lead and attention item in webPageState and renders 'chief' in each row and item card", async () => {
		// Seed an old store with a TeamLeadRecord and AttentionItems lacking orchestratorId (and without the word "chief" in any text).
		{
			const { harness } = await openFreshHarness();
			await saveTeamLeadRecord(harness, {
				childId: "team-lead-7",
				task: "Fix the reader queue",
				sessionFile: TEAM_LEAD_FILE,
				secrets: [],
				startedAt: NOW - 5_000,
				grantRule: 1,
			});
			await harness.commit(async (tx) => {
				await tx.doc(OldAttentionItems, "hash-lead-item", {
					childId: "team-lead-7",
					level: "N1",
					verdict: "ASK",
					ruleId: "no-match",
					actionHash: "hash-lead-item",
					readingHash: "reading-1",
					text: "Run the unit suite.",
					reason: "No rule matched, so the gate asks you.",
					number: 1,
					time: NOW - 2_000,
				});
				await tx.doc(OldAttentionItems, "hash-post-item", {
					level: "N1",
					verdict: "ASK",
					ruleId: "no-match",
					actionHash: "hash-post-item",
					readingHash: "",
					text: "Ship the release.",
					reason: "No rule matched, so the gate asks you.",
					number: 2,
					time: NOW - 1_000,
				});
			}, BACKGROUND_CONTEXT);
			await harness.close(context);
			openHarnesses.pop();
		}

		// Open the oversight host on the old store and compute webPageState.
		const startOversightHost = await loadStartOversightHost();
		const faux = createModels();
		const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
		const { port } = fakeProcessPort(files, {});
		const fake = fakeRoute();
		const notifications = await fakeNotifier(storeFile);
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: faux,
			route: fake.route,
			ports: port,
			notifier: notifications.notifier,
			now: () => NOW,
		});
		openHarnesses.push(host.harness);

		const state = await webPageState(host, storeFile);
		expect(state.teamLeads).toHaveLength(1);
		expect(state.attention).toHaveLength(2);
		for (const lead of state.teamLeads) {
			expect(hasOwnerChief(lead as unknown as Record<string, unknown>), `teamLead ${lead.id} must carry owner "chief"`).toBe(true);
		}
		for (const item of state.attention) {
			expect(hasOwnerChief(item as unknown as Record<string, unknown>), `attention item #${item.number} must carry owner "chief"`).toBe(true);
		}

		// Render that state on the page DOM via page_view.js and verify every team lead row and item card displays "chief".
		vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
		const doc = new FakeDocument(ALL_IDS);
		(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
		const noop = () => {};
		doc.addEventListener = noop as typeof doc.addEventListener;
		const location = { hash: "", pathname: "/", reload() {} };
		stub("document", doc);
		stub("location", location);
		stub("history", { replaceState: (_d: unknown, _t: string, url: string) => { location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : ""; } });
		stub("sessionStorage", storage({ "priority.pageToken": "token-1" }));
		stub("localStorage", storage());
		stub("addEventListener", noop);
		stub("window", { addEventListener: noop });
		stub("fetch", async (path: string) => ({ ok: path === "/api/state", status: 200, json: async () => state as unknown as WebPageState }));

		vi.resetModules();
		await import("../engineer_channels/web_page/page_view.js");
		await flush();

		const leadRows = (doc.getElementById("lead-list") as FakeElement).querySelectorAll("button.lead");
		expect(leadRows).toHaveLength(1);
		expect(leadRows[0]!.textContent).toContain("chief");

		const itemCards = (doc.getElementById("items") as FakeElement).querySelectorAll(".item");
		expect(itemCards).toHaveLength(2);
		for (const card of itemCards) {
			expect(card.textContent).toContain("chief");
		}
	});
});
