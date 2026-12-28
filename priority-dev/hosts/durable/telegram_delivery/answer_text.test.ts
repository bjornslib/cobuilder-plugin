// The text that Telegram gets as the reply of one turn, read after the next input was answered too: a late read of the gateway.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, expect, it } from "vitest";
import { type LoopHost, openLoopHost } from "../test_support/orchestrator_loop_scene.ts";
import { times } from "../test_support/repeating_call_model.ts";
import { answerText } from "./engineer_message.ts";

let dir: string;
let scene: LoopHost;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "answer-text-"));
	scene = await openLoopHost(join(dir, "store.sqlite"));
});

afterEach(async () => {
	await scene.close();
	await rm(dir, { recursive: true, force: true });
});

/** The id of the answer entry of the input that was submitted as `requestId`. */
async function answerOf(requestId: string): Promise<number> {
	const { harness, orchestratorId } = scene.host;
	const record = await harness.commit((tx) => tx.submissionByRequest(Number(orchestratorId) as ConversationId, requestId), BACKGROUND_CONTEXT);
	const settled = await (await harness.submission(record!.id, BACKGROUND_CONTEXT))!.wait(BACKGROUND_CONTEXT);
	if (settled.type !== "input" || settled.status !== "done") throw new Error(`The input ${requestId} has no answer`);
	return Number(settled.answer);
}

it("of a turn that the guard ends holds its note, and no text of the turn of the next input", async () => {
	scene.model.play(times(12, { name: "session_transcript", args: { childId: "nobody" } }));
	await scene.submit("go");
	const before = await scene.settled();
	await scene.submit("later, the next input");
	await scene.settled(before);

	const { text } = await answerText(scene.host.harness, scene.host.orchestratorId, await answerOf("go"));
	expect(text).toContain("session_transcript");
	expect(text).not.toContain("Heard: later, the next input");
});
