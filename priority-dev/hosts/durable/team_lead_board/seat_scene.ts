import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConversationId } from "@earendil-works/pi-durable";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { expect, onTestFinished } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { boardModel } from "../orchestrator_board/board_scene.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, TOKEN, TOKEN_NAME, VAULT_DIR } from "../test_support/secret_sharing_modules.ts";
import { context } from "../test_support/transcript_reader.ts";
import type { BoardArgs, BridgeResult, TeamLeadBoard } from "./team_lead_board_contract.ts";

// The live host with real Durable and real Board. The route is a fake that keeps the TeamLeadBoard that the host gives to `onBoard`.

export const LEAD_A = "team-lead-7";
export const LEAD_B = "team-lead-8";

export const storeFile = () => join(mkdtempSync(join(tmpdir(), "seat-")), "store.sqlite");

/** The fake machine with a vault of one secret. */
function machine(): ProcessPort {
	const { port } = fakeProcessPort({}, {});
	return {
		async run(argv, options) {
			if (argv[0] === "ls" && argv.at(-1) === VAULT_DIR) return { exitCode: 0, stdout: `${TOKEN_NAME}\n`, stderr: "" };
			if (argv[0] === "cat" && argv[1] === `${VAULT_DIR}/${TOKEN_NAME}`) return { exitCode: 0, stdout: `${TOKEN}\n`, stderr: "" };
			return port.run(argv, options);
		},
	};
}

export async function startSeatHost(store: string, extra: { now?: () => number; vault?: boolean; boardBudgetMs?: number } = {}) {
	const startOversightHost = await loadStartOversightHost();
	const createRedactor = extra.vault === true ? await loadCreateRedactor() : undefined;
	const model = boardModel();
	const notifications = await fakeNotifier(store);
	let board: TeamLeadBoard | undefined;
	const route = { ...fakeRoute().route, onBoard: (next: TeamLeadBoard) => void (board = next) };
	const host = await startOversightHost({
		storeFile: store,
		model: SCRIPTED_MODEL,
		models: model.models,
		route,
		ports: machine(),
		notifier: notifications.notifier,
		...(extra.now === undefined ? {} : { now: extra.now }),
		...(extra.boardBudgetMs === undefined ? {} : { boardBudgetMs: extra.boardBudgetMs }),
		...(createRedactor === undefined ? {} : { secrets: { vaultDir: VAULT_DIR, redactor: createRedactor({ env: {} }) } }),
	} as Parameters<typeof startOversightHost>[0]);
	let closed = false;
	const close = async () => {
		if (!closed) await host.harness.close(context);
		closed = true;
	};
	onTestFinished(close);
	expect(board, "the host must give route.onBoard the TeamLeadBoard").toBeDefined();
	return {
		harness: host.harness,
		orchestratorId: host.orchestratorId,
		offered: model.offered,
		/** The host's own start of a team lead, through the fake route. */
		startTeamLead: (task: string) => host.startTeamLead(task),
		/** The model requests of the scripted provider, which is the only provider that the host was given. */
		modelRequests: model.requests,
		storeFile: store,
		close,
		/** One board dialog of a team lead process. */
		call: (childId: string, args: BoardArgs): Promise<BridgeResult> => board!.callBoard(childId, randomUUID(), args),
		/** What the route does after it wrote a response that holds these pending outcomes. */
		markLeadReported: (childId: string, requestIds: string[]) => board!.markLeadReported(childId, requestIds),
	};
}

export type SeatHost = Awaited<ReturnType<typeof startSeatHost>>;

export async function savedPosts(h: SeatHost) {
	const storage = await openNodeSqliteStorage(h.storeFile);
	const threads = await readSavedThreads(storage, Number(h.orchestratorId) as ConversationId, context);
	await storage.close(context);
	return threads.flatMap((thread) => thread.posts.map((post) => ({ threadId: thread.threadId, author: post.author, text: post.text })));
}

export const conversationCount = (h: SeatHost) => h.harness.commit(async (tx) => (await tx.scanConversations({}, 100)).items.length, context);

/** The post of one lead into a channel of the test. It must succeed. */
export async function post(h: SeatHost, childId: string, text: string) {
	const result = await h.call(childId, { action: "post", new_channel_name: "findings", text });
	expect(result, `post of ${childId}`).toMatchObject({ v: 1, ok: true });
	const saved = (await savedPosts(h)).find((row) => row.text === text);
	expect(saved, `the post "${text}" must be on the board`).toBeDefined();
	return saved!;
}

/** The text of the one data block of an accepted call, after the checks of its shape. */
export function blockData(result: BridgeResult, childId: string): string {
	expect(result).toMatchObject({ v: 1, ok: true });
	const block = /^<board-data ([^<>\n]*)>\n([^\n]*)\n<\/board-data>$/.exec(result.ok ? result.text : "");
	expect(block, result.ok ? result.text : result.reason).not.toBeNull();
	expect(block![1]).toContain(childId);
	expect(block![2], "the quoted data must hold no raw < or >").not.toMatch(/[<>]/);
	return JSON.parse(block![2]!) as string;
}
