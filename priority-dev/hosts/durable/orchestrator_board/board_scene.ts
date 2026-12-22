import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { type ConversationId, createRegistry, defineExtension, type Harness } from "@earendil-works/pi-durable";
import { Harness as DurableHarness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createBoard, readSavedThreads } from "@howaboua/pi-durable-board";
import { expect } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { context } from "../test_support/transcript_reader.ts";

// Real Durable and real Board 0.13.0. The scripted model makes one `board` call for each input "BOARD <json of the arguments>".
const CALL = "BOARD ";
const AGENT = { model: { provider: "faux", modelId: "scripted" }, instructions: "Test conversation." };

export type BoardResult = { isError: boolean; text: string; details: Record<string, unknown> };

export function boardModel(): { models: Models; offered: Set<string>; schemas: Map<string, unknown>; requests(): number } {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const offered = new Set<string>();
	const schemas = new Map<string, unknown>();
	const router: FauxResponseFactory = async ({ messages }) => {
		for (const message of messages) if (message.role === "system") for (const tool of message.toolsAdded ?? []) {
			offered.add(tool.name);
			schemas.set(tool.name, tool.parameters);
		}
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user" && text.startsWith(CALL)) return fauxAssistantMessage(fauxToolCall("board", JSON.parse(text.slice(CALL.length))), { stopReason: "toolUse" });
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 200 }, () => router));
	return { models, offered, schemas, requests: () => faux.state.callCount };
}

async function conversationOf(harness: Harness, id: string | ConversationId) {
	const conversation = await harness.conversation(Number(id) as ConversationId, context);
	if (conversation === undefined) throw new Error(`No conversation ${id}`);
	return conversation;
}

let requests = 0;

export async function submitText(harness: Harness, id: string | ConversationId, content: string) {
	const conversation = await conversationOf(harness, id);
	const submission = await conversation.submit({ type: "input", content, requestId: `board-test-${process.pid}-${Date.now()}-${requests++}`, whenBusy: "followUp" }, context);
	await submission.wait(context);
	return conversation.context(context);
}

/** One `board` call of one conversation, and the tool result of that call. */
export async function boardCall(harness: Harness, id: string | ConversationId, args: Record<string, unknown>): Promise<BoardResult> {
	const view = await submitText(harness, id, CALL + JSON.stringify(args));
	const result = view.messages.filter((message) => message.role === "toolResult" && message.toolName === "board").at(-1);
	if (result?.role !== "toolResult") throw new Error("The call has no board result");
	return { isError: result.isError === true, text: messageText(result), details: (result.details ?? {}) as Record<string, unknown> };
}

export async function startHost(storeFile: string) {
	const startOversightHost = await loadStartOversightHost();
	const model = boardModel();
	const { port } = fakeProcessPort({}, {});
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fakeRoute().route, ports: port, notifier: notifications.notifier });
	return { harness: host.harness, orchestratorId: host.orchestratorId, offered: model.offered, schemas: model.schemas, storeFile };
}

export type Host = Awaited<ReturnType<typeof startHost>>;

/** The orchestrator's own call. It first asserts that the model was offered the `board` tool, so no test passes on "no such tool". */
export async function orchestratorCall(host: Host, args: Record<string, unknown>): Promise<BoardResult> {
	const result = await boardCall(host.harness, host.orchestratorId, args);
	expect([...host.offered], "the orchestrator must be offered its own board tool").toContain("board");
	return result;
}

/** One thread with the orchestrator as its family anchor, written through Board's host API. */
export function seedThread(harness: Harness, orchestratorId: string) {
	return harness.commit((tx) => createBoard().ensureThread(tx, { conversationId: Number(orchestratorId) as ConversationId, key: "seed", channel: "findings", text: "The parser accepts the new format." }), context);
}

export const looseConversation = async (harness: Harness) =>
	(await harness.createConversation({ ownership: { kind: "ownerless" }, agent: { ...AGENT, extensions: [createBoard().extension] } }, context)).id;

/** A second member of the orchestrator's family, and its board address. */
export async function familyMember(host: Host) {
	const id = await looseConversation(host.harness);
	await host.harness.commit((tx) => createBoard().enrol(tx, { conversationId: id, anchorConversationId: Number(host.orchestratorId) as ConversationId }), context);
	const help = await boardCall(host.harness, id, { action: "help" });
	return { id, address: String(help.details["agent_name"]) };
}

/**
 * A store that a host without the orchestrator's board made: the root selects only `extensions`.
 * `before` runs on a plain Board host of that store, so it can set up the board with real Board calls.
 */
export async function makeStore<T>(storeFile: string, extensions: "none" | "board", before: (harness: Harness, rootId: string) => Promise<T>): Promise<T & { rootId: string }> {
	const model = boardModel();
	const board = createBoard({ summary: false });
	const registry = createRegistry();
	const tools = defineExtension({ name: "team-lead-oversight", tools: [] });
	registry.install(tools);
	registry.install(board.extension);
	const storage = await openNodeSqliteStorage(storeFile);
	const harness = await DurableHarness.open(storage, { models: model.models, registry }, context);
	board.bind(harness, storage);
	const root = await harness.root(context, { agent: { ...AGENT, extensions: extensions === "board" ? [tools, board.extension] : [tools] } });
	harness.resume();
	const made = await before(harness, String(root.id));
	await harness.close(context);
	board.unbind(harness);
	await storage.close(context);
	return { ...made, rootId: String(root.id) };
}

/** Everything a write action of the tool could change: threads, posts, status, channels, and who belongs to the board. */
export async function boardState(host: Host, members: ConversationId[] = []) {
	const root = Number(host.orchestratorId) as ConversationId;
	const storage = await openNodeSqliteStorage(host.storeFile);
	const saved = await readSavedThreads(storage, root, context);
	await storage.close(context);
	const board = createBoard();
	const [status, families] = await host.harness.commit(async (tx) => [await board.threads(tx, root), await Promise.all(members.map((id) => board.family(tx, id)))] as const, context);
	const listed = await orchestratorCall(host, { action: "get_channels" });
	expect(listed.isError, listed.text).toBe(false);
	return { saved, status, families, channels: listed.details["results"] };
}
