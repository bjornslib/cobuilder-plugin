// The wake host with an orchestrator that a test can keep busy: the turn of the input HOLD stays open until `release`.
// It imports no test runner, so the killable child process uses it too.
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { ConversationId } from "@earendil-works/pi-durable";
import { messageText } from "../test_support/scripted_model.ts";
import { context } from "../test_support/transcript_reader.ts";
import type { WakeHost } from "./wake_host.ts";

export const HOLD = "HOLD";

/** `requests` holds the newest message of each request to the orchestrator model. */
export function holdingModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted", contextWindow: 10_000_000 }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const gate = Promise.withResolvers<void>();
	const held = Promise.withResolvers<void>();
	const requests: string[] = [];
	const router: FauxResponseFactory = async ({ messages }) => {
		const text = messageText([...messages].reverse().find((message) => message.role !== "system"));
		requests.push(text);
		if (text === HOLD) {
			held.resolve();
			await gate.promise;
		}
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 2000 }, () => router));
	return { models, requests, held: held.promise, release: gate.resolve };
}

/** Start the turn that stays open. A store that already has it starts nothing. */
export async function holdTurn(h: WakeHost): Promise<void> {
	const conversation = (await h.harness.conversation(Number(h.orchestratorId) as ConversationId, context))!;
	await conversation.submit({ type: "input", content: HOLD, requestId: "hold-1", whenBusy: "followUp" }, context);
}

export const textOf = (at: number) => `message ${at}.`;
/** The text of post `at`, filled up to `size` characters. */
export const longText = (size: number) => (at: number) => textOf(at).padEnd(size, "x");

/** `count` posts that name /root, from two team leads in turn, into `threads` threads. `between` runs after each post. It answers the thread of each post. */
export async function postMany(h: WakeHost, leads: readonly [string, string], count: number, threads: number, between: () => Promise<void> | void = () => {}, textAt = textOf): Promise<string[]> {
	const threadIds: string[] = [];
	const threadOf: string[] = [];
	for (let at = 0; at < count; at++) {
		const lead = leads[at % 2]!;
		const thread = at % threads;
		const text = textAt(at);
		if (at < threads) {
			await h.call(lead, { action: "post", new_channel_name: "findings", text, agents_to_notify: ["/root"] });
			threadIds.push((await h.posts()).find((row) => row.text === text)!.threadId);
		} else await h.call(lead, { action: "reply", thread_id: threadIds[thread]!, text, agents_to_notify: ["/root"] });
		threadOf.push(threadIds[thread]!);
		await between();
	}
	return threadOf;
}
