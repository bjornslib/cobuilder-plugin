// Probe: an admitted host input wakes the idle orchestrator, and a repeat requestId admits nothing. Real model, real SQLite store.
// Env: NVIDIA_API_KEY (required), PROBE_MODEL (default nvidia/mistralai/mistral-large-4-1t-a52b), PROBE_STORE (default: a fresh temp file).
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LiveDoc } from "@earendil-works/pi-durable";
import { admitHostInput } from "../../hosts/durable/conversation_host/host_input.ts";
import { startHost } from "../../hosts/durable/conversation_host/orchestrator_host.ts";
import { context, isIdle, textsOf, waitUntil } from "../../hosts/durable/test_support/transcript_reader.ts";

const model = process.env.PROBE_MODEL ?? "nvidia/mistralai/mistral-large-4-1t-a52b";
const storeFile = process.env.PROBE_STORE ?? join(await mkdtemp(join(tmpdir(), "wake-input-")), "store.sqlite");
const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);

const { harness, orchestratorId } = await startHost({ storeFile, model });
log(`host started: store=${storeFile} model=${model} orchestrator=${orchestratorId}`);

// A failed model call ends a run with `pi.live.runFailure`; stop and say so instead of waiting for an answer that never comes.
async function modelFailure(): Promise<string | undefined> {
	const live = await harness.snapshot(LiveDoc, Number(orchestratorId) as never, context);
	return live?.runFailure === undefined ? undefined : `${live.runFailure.reason}: ${live.runFailure.detail ?? ""}`.slice(0, 300);
}
async function failIfModelFailed(): Promise<void> {
	const failure = await modelFailure();
	if (failure === undefined) return;
	log(`run failed: ${failure}`);
	await harness.close(context);
	process.exit(2);
}

// Leave the orchestrator alone for a while: no input, so it is idle.
await new Promise((resolve) => setTimeout(resolve, 5000));
const idleBefore = await isIdle(harness, orchestratorId);
log(`orchestrator idle after 5 s with no input: ${idleBefore}; assistant answers so far: ${(await textsOf(harness, orchestratorId, "assistant")).length}`);

const input = "Host status check: reply with the single word pong.";
await admitHostInput(harness, orchestratorId, input, "wake-input-1");
log(`host input admitted: ${input}`);
const answers = await waitUntil(
	async () => {
		await failIfModelFailed();
		return textsOf(harness, orchestratorId, "assistant");
	},
	(texts) => texts.length > 0,
	120_000,
);
log(`orchestrator answered: ${answers.at(-1)}`);

// The same requestId again: Durable keeps the first submission.
await admitHostInput(harness, orchestratorId, input, "wake-input-1");
await new Promise((resolve) => setTimeout(resolve, 3000));
const users = (await textsOf(harness, orchestratorId, "user")).filter((text) => text.includes("Host status check"));
const finalAnswers = await textsOf(harness, orchestratorId, "assistant");
log(`after a repeat requestId: user inputs=${users.length}, assistant answers=${finalAnswers.length}`);

const conversation = await harness.conversation(Number(orchestratorId) as never, context);
const view = await conversation?.context(context);
log("orchestrator transcript:");
for (const message of view?.messages ?? []) {
	const body =
		message.role === "assistant"
			? message.content.map((block) => (block.type === "text" ? block.text : block.type === "toolCall" ? `[toolCall ${block.name}]` : "")).join("")
			: JSON.stringify((message as { content: unknown }).content);
	const stamp = "timestamp" in message ? new Date((message as { timestamp: number }).timestamp).toISOString() : "-";
	console.log(`  ${stamp} ${message.role}: ${body}`);
}

const verdict = { idleBefore, userInputs: users.length, answers: finalAnswers.length, finalAnswer: finalAnswers.at(-1) };
log(`verdict: ${JSON.stringify(verdict)}`);
await harness.close(context);
process.exit(idleBefore && users.length === 1 && finalAnswers.length === 1 ? 0 : 1);
