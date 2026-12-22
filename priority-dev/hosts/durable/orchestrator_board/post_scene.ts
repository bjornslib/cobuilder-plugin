import { DatabaseSync } from "node:sqlite";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { ConversationId } from "@earendil-works/pi-durable";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { expect } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { documentValue, waitingWorkReport } from "../waiting_work_report/waiting_work_report.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT, toolResultTexts } from "../test_support/oversight_modules.ts";
import { CORE_POLICY_FILE, loadOpenPolicySource, type PolicySource } from "../test_support/policy_source_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, TOKEN, TOKEN_NAME, VAULT_DIR } from "../test_support/secret_sharing_modules.ts";
import { REPLY_TEXT, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { submitText } from "./board_scene.ts";

// The live host with a real policy file, a real vault redactor, and a scripted model. An input "BOARD <json>" makes one `board` call,
// "BOARD_POST <json>" one `board_post` call, and a team lead stop makes one `steer_team_lead` reply.

/** The document kind of a held post (HeldPost of 03-program-design.md), one document for each action hash. */
export const HELD_POST_KIND = "priority.held_post";
export const NOW = 1_700_000_000_000;

const CALLS = [["BOARD_POST ", "board_post"], ["BOARD ", "board"]] as const;

function postModel(): { models: Models; offered: Set<string> } {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const offered = new Set<string>();
	const router: FauxResponseFactory = async ({ messages }) => {
		for (const message of messages) if (message.role === "system") for (const tool of message.toolsAdded ?? []) offered.add(tool.name);
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user") {
			for (const [prefix, tool] of CALLS) {
				if (text.startsWith(prefix)) return fauxAssistantMessage(fauxToolCall(tool, JSON.parse(text.slice(prefix.length))), { stopReason: "toolUse" });
			}
			const childId = /team-lead-\d+/.exec(text)?.[0];
			if (text.includes("<team-lead-data") && childId !== undefined) {
				return fauxAssistantMessage(fauxToolCall("steer_team_lead", { childId, text: REPLY_TEXT, followsD1: false }), { stopReason: "toolUse" });
			}
		}
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 200 }, () => router));
	return { models, offered };
}

/** The fake machine with a vault of one secret. */
function machine(): ProcessPort {
	const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, structuredClone(STEERABLE_READ_OUTPUT) as Record<string, unknown>);
	return {
		async run(argv, options) {
			if (argv[0] === "ls" && argv.at(-1) === VAULT_DIR) return { exitCode: 0, stdout: `${TOKEN_NAME}\n`, stderr: "" };
			if (argv[0] === "cat" && argv[1] === `${VAULT_DIR}/${TOKEN_NAME}`) return { exitCode: 0, stdout: `${TOKEN}\n`, stderr: "" };
			return port.run(argv, options);
		},
	};
}

/** `send` replaces the fake notifier, so a test can keep a call inside its hold. */
export async function startPostHost(storeFile: string, send?: () => Promise<void>) {
	const startOversightHost = await loadStartOversightHost();
	const openPolicySource = await loadOpenPolicySource();
	const createRedactor = await loadCreateRedactor();
	const policy: PolicySource = openPolicySource({ file: `${storeFile}.policy.json`, defaultFile: CORE_POLICY_FILE, now: () => NOW, log: () => {} });
	const model = postModel();
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const deciderCalls: unknown[] = [];
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: model.models,
		route: fake.route,
		ports: machine(),
		notifier: send === undefined ? notifications.notifier : { send },
		now: () => NOW,
		policy,
		secrets: { vaultDir: VAULT_DIR, redactor: createRedactor({ env: {} }) },
		decider: {
			fetch: async (...args: unknown[]) => {
				deciderCalls.push(args);
				return new Response(JSON.stringify({ p_allow: 1 }));
			},
			env: {},
		},
	} as Parameters<typeof startOversightHost>[0]);
	return { harness: host.harness, orchestratorId: host.orchestratorId, offered: model.offered, storeFile, host, policy, fake, notifications, deciderCalls };
}

export type PostHost = Awaited<ReturnType<typeof startPostHost>>;

/** One `board_post` call of the orchestrator. It first asserts that the model was offered the tool, so no test passes on "no such tool". */
export async function postCall(h: PostHost, args: Record<string, unknown>): Promise<{ isError: boolean; text: string }> {
	const view = await submitText(h.harness, h.orchestratorId, `BOARD_POST ${JSON.stringify(args)}`);
	expect([...h.offered], "the orchestrator must be offered board_post").toContain("board_post");
	const result = view.messages.filter((message) => message.role === "toolResult" && message.toolName === "board_post").at(-1);
	if (result?.role !== "toolResult") throw new Error("The call has no board_post result");
	return { isError: result.isError === true, text: messageText(result) };
}

/** Every post on the board of the orchestrator, as the store saved it. */
export async function savedPosts(h: PostHost) {
	const storage = await openNodeSqliteStorage(h.storeFile);
	const threads = await readSavedThreads(storage, Number(h.orchestratorId) as ConversationId, context);
	await storage.close(context);
	return threads.flatMap((thread) => thread.posts.map((post) => ({ threadId: thread.threadId, channel: thread.channel, author: post.author, text: post.text })));
}

function documentsOf<T>(storeFile: string, kind: string): T[] {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		const rows = db.prepare("SELECT id FROM documents WHERE kind = ? ORDER BY id").all(kind) as { id: number }[];
		return rows.map(({ id }) => documentValue(db, id) as T);
	} finally {
		db.close();
	}
}

export type HeldPost = { actionHash: string; args: Record<string, unknown>; state: string };
export const heldPosts = (h: PostHost) => documentsOf<HeldPost>(h.storeFile, HELD_POST_KIND);

export type Item = { childId: string; verdict: string; ruleId: string; actionHash: string; text?: string; reason?: string };
export const attentionItems = (h: PostHost) => waitingWorkReport(h.storeFile).attention as Item[];

/** One stop of the team lead, after which the scripted orchestrator sends its reply steer. */
export async function replyAtStop(h: PostHost): Promise<void> {
	await h.host.startTeamLead("Fix the reader queue");
	const before = (await toolResultTexts(h.harness, h.orchestratorId)).length;
	await h.fake.stop("m4");
	await waitUntil(
		() => toolResultTexts(h.harness, h.orchestratorId),
		(texts) => texts.length > before,
	);
}

