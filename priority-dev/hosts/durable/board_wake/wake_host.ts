// The live host with real Durable and real Board for the wake tests, with a test clock. It imports no test runner at its
// own level of work, so the killable child process uses it too.
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { ConversationId } from "@earendil-works/pi-durable";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { PolicySource } from "../policy_source/policy_source.ts";
import type { OversightEvent, OversightHost } from "../team_lead_oversight/oversight_host.ts";
import type { TeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, TOKEN, TOKEN_NAME, VAULT_DIR } from "../test_support/secret_sharing_modules.ts";
import { context, textsOf } from "../test_support/transcript_reader.ts";
import type { BoardArgs, BridgeResult, TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";

export const START = Date.UTC(2026, 11, 22, 12);

/** The host's clock and timers. A timer fires only inside `advance`, when its time has come. */
export function testClock(start = START) {
	let time = start;
	let nextId = 0;
	const timers = new Map<number, { due: number; run(): unknown }>();
	return {
		now: () => time,
		setTimer(run: () => unknown, ms: number): () => void {
			const id = nextId++;
			timers.set(id, { due: time + Math.max(0, ms), run });
			return () => void timers.delete(id);
		},
		advance(ms: number): void {
			const end = time + ms;
			for (;;) {
				const next = [...timers].filter(([, timer]) => timer.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
				if (next === undefined) break;
				timers.delete(next[0]);
				time = Math.max(time, next[1].due);
				void next[1].run();
			}
			time = end;
		},
	};
}
export type TestClock = ReturnType<typeof testClock>;

/** The orchestrator model: one `board_post` call for each input "BOARD_POST <json>", one `steer_team_lead` call for each input "STEER <json>", else one short text. */
function wakeModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const router: FauxResponseFactory = async ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user" && text.startsWith("BOARD_POST ")) return fauxAssistantMessage(fauxToolCall("board_post", JSON.parse(text.slice(11))), { stopReason: "toolUse" });
		if (last?.role === "user" && text.startsWith("STEER ")) return fauxAssistantMessage(fauxToolCall("steer_team_lead", JSON.parse(text.slice(6))), { stopReason: "toolUse" });
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 300 }, () => router));
	return models;
}

/** The fake machine with a vault of one secret. `port` runs each other command. */
function machine(port: ProcessPort = fakeProcessPort({}, {}).port): ProcessPort {
	return {
		async run(argv, options) {
			if (argv[0] === "ls" && argv.at(-1) === VAULT_DIR) return { exitCode: 0, stdout: `${TOKEN_NAME}\n`, stderr: "" };
			if (argv[0] === "cat" && argv[1] === `${VAULT_DIR}/${TOKEN_NAME}`) return { exitCode: 0, stdout: `${TOKEN}\n`, stderr: "" };
			return port.run(argv, options);
		},
	};
}

export type WakeHostOptions = { dailyCap?: number; route?: Partial<TeamLeadRoute>; policy?: PolicySource; ports?: ProcessPort; observe?(event: OversightEvent): void; models?: Models };

export async function startWakeHost(storeFile: string, clock: TestClock, options: WakeHostOptions = {}) {
	const startOversightHost = await loadStartOversightHost();
	const createRedactor = await loadCreateRedactor();
	let board: TeamLeadBoard | undefined;
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: options.models ?? wakeModel(),
		route: { ...fakeRoute().route, onBoard: (next: TeamLeadBoard) => void (board = next), ...options.route },
		...(options.policy === undefined ? {} : { policy: options.policy }),
		ports: machine(options.ports),
		observe: options.observe,
		notifier: (await fakeNotifier(storeFile)).notifier,
		secrets: { vaultDir: VAULT_DIR, redactor: createRedactor({ env: {} }) },
		now: clock.now,
		wake: { setTimer: clock.setTimer, ...(options.dailyCap === undefined ? {} : { dailyCap: options.dailyCap }) },
	} as Parameters<typeof startOversightHost>[0]);
	/** One input for the orchestrator; the text of the newest tool result after its turn. */
	const orchestratorInput = async (content: string): Promise<string> => {
		const conversation = (await host.harness.conversation(Number(host.orchestratorId) as ConversationId, context))!;
		const submission = await conversation.submit({ type: "input", content, requestId: randomUUID(), whenBusy: "followUp" }, context);
		await submission.wait(context);
		const view = await conversation.context(context);
		return messageText(view.messages.filter((message) => message.role === "toolResult").at(-1));
	};
	return {
		harness: host.harness,
		orchestratorId: host.orchestratorId,
		startTeamLead: host.startTeamLead,
		/** One board dialog of a team lead process. */
		async call(childId: string, args: BoardArgs): Promise<string> {
			const result: BridgeResult = await board!.callBoard(childId, randomUUID(), args);
			if (!result.ok) throw new Error(result.reason);
			return result.text;
		},
		/** One `board_post` call of the orchestrator; the text of its tool result. */
		orchestratorPost: (args: BoardArgs) => orchestratorInput(`BOARD_POST ${JSON.stringify(args)}`),
		/** One `steer_team_lead` call of the orchestrator; the text of its tool result. */
		orchestratorSteer: (args: { childId: string; text: string; followsD1: boolean }) => orchestratorInput(`STEER ${JSON.stringify(args)}`),
		/** The oversight host itself, as the web gateway holds it. */
		oversight: host as unknown as OversightHost,
		/** The wake inputs that the orchestrator's transcript holds, in order. */
		inputs: async () => (await textsOf(host.harness, host.orchestratorId, "user")).filter((text) => text.startsWith("<board-data")),
		answers: async () => (await textsOf(host.harness, host.orchestratorId, "assistant")).filter((text) => text === "Heard").length,
		async posts() {
			const storage = await openNodeSqliteStorage(storeFile);
			const threads = await readSavedThreads(storage, Number(host.orchestratorId) as ConversationId, context);
			await storage.close(context);
			return threads.flatMap((thread) => thread.posts.map((post) => ({ threadId: thread.threadId, messageId: post.messageId, author: post.author, text: post.text })));
		},
		close: () => host.harness.close(context),
	};
}
export type WakeHost = Awaited<ReturnType<typeof startWakeHost>>;

/** The request ids of the wake inputs that the store holds. */
export function wakeRequestIds(storeFile: string): string[] {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		return (db.prepare("SELECT request_id FROM submissions WHERE request_id LIKE 'board:%' ORDER BY id").all() as { request_id: string }[]).map((row) => row.request_id);
	} finally {
		db.close();
	}
}
