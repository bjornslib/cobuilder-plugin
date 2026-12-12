// Probe: an Agents report from a team lead wakes the idle orchestrator. Real model, real SQLite store.
// Env: NVIDIA_API_KEY (required), PROBE_MODEL (default nvidia/mistralai/mistral-large-4-1t-a52b), PROBE_STORE (default: a fresh temp file).
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LiveDoc } from "@earendil-works/pi-durable";
import { admitHostInput } from "../../hosts/durable/conversation_host/host_input.ts";
import { startHost } from "../../hosts/durable/conversation_host/orchestrator_host.ts";
import { context, isIdle, textsOf } from "../../hosts/durable/test_support/transcript_reader.ts";

const model = process.env.PROBE_MODEL ?? "nvidia/mistralai/mistral-large-4-1t-a52b";
const storeFile = process.env.PROBE_STORE ?? join(await mkdtemp(join(tmpdir(), "wake-report-")), "store.sqlite");
const at = () => new Date().toISOString();
const log = (line: string) => console.log(`${at()} ${line}`);
const isReport = (text: string) => text.startsWith("[Agent result]");
const clip = (text: string) => (text.length > 160 ? `${text.slice(0, 160)}...` : text).replaceAll("\n", "\\n");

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

const task = "Write three plain sentences on why a durable queue helps a build team, then end with the word DONE.";
const input =
	`Spawn one team_lead with the agents tool (blocking false) and this message: "TASK: ${task}" ` +
	"After the tool call, answer only: Delegated.";
await admitHostInput(harness, orchestratorId, input, "wake-report-1");
log(`host input admitted: ${clip(input)}`);

// Watch the orchestrator until the report has come and been answered. Each event is logged when a poll first sees it,
// and the poll time is logged too, so a late line is not read as a late event. The transcript below has the event times.
let idleBeforeReport: string | undefined;
let delegatedAt: string | undefined;
let reportSeen = false;
let slowestPollMs = 0;
const deadline = Date.now() + 180_000;
let users: string[] = [];
let answers: string[] = [];
while (Date.now() < deadline) {
	const pollStart = Date.now();
	users = await textsOf(harness, orchestratorId, "user");
	answers = await textsOf(harness, orchestratorId, "assistant");
	const idle = await isIdle(harness, orchestratorId);
	slowestPollMs = Math.max(slowestPollMs, Date.now() - pollStart);
	const reports = users.filter(isReport);
	if (delegatedAt === undefined && answers.some((text) => text.includes("Delegated"))) {
		delegatedAt = at();
		log("poll sees the orchestrator answer to the input: Delegated.");
	}
	if (idleBeforeReport === undefined && reports.length === 0 && delegatedAt !== undefined && idle) {
		idleBeforeReport = at();
		log("poll sees the orchestrator IDLE (no run) and no report yet");
	}
	if (!reportSeen && reports.length > 0) {
		reportSeen = true;
		log(`poll sees the report in the orchestrator: ${clip(reports[0] ?? "")}`);
	}
	if (reports.length > 0 && answers.length >= 2 && idle) {
		log("poll sees the orchestrator answer to the report, and idle again");
		break;
	}
	await failIfModelFailed();
	await new Promise((resolve) => setTimeout(resolve, 100));
}
log(`slowest poll: ${slowestPollMs} ms`);
await new Promise((resolve) => setTimeout(resolve, 3000));
users = await textsOf(harness, orchestratorId, "user");
answers = await textsOf(harness, orchestratorId, "assistant");
const reports = users.filter(isReport);

const conversation = await harness.conversation(Number(orchestratorId) as never, context);
const view = await conversation?.context(context);
log("orchestrator transcript:");
for (const message of view?.messages ?? []) {
	const body =
		message.role === "assistant"
			? message.content.map((block) => (block.type === "text" ? block.text : block.type === "toolCall" ? `[toolCall ${block.name}]` : "")).join("")
			: typeof (message as { content: unknown }).content === "string"
				? ((message as { content: string }).content)
				: JSON.stringify((message as { content: unknown }).content);
	const stamp = "timestamp" in message ? new Date((message as { timestamp: number }).timestamp).toISOString() : "-";
	console.log(`  ${stamp} ${message.role}: ${clip(body)}`);
}

const verdict = {
	idleBeforeReport: idleBeforeReport !== undefined,
	reportCount: reports.length,
	answeredAfterReport: answers.length >= 2,
	finalAnswer: answers.at(-1),
};
log(`verdict: ${JSON.stringify(verdict)}`);
await harness.close(context);
process.exit(verdict.idleBeforeReport && verdict.reportCount === 1 && verdict.answeredAfterReport ? 0 : 1);
