// Probe host for slice 3: one real host that delegates a long task, so a second process can take waiting-work reports beside it.
// It prints the store file, `DELEGATED` when the orchestrator answered the spawn, `SETTLED` when the report has been answered and
// both conversations are idle, and then keeps the host open for PROBE_LINGER_MS (default 180000) so a last report runs beside it.
// Env: OLLAMA_API_KEY, PROBE_STORE (required), PROBE_MODEL (default ollama/deepseek-v4-pro:0813),
// PROBE_TEAM_LEAD_MODEL (default ollama/glm-5.4), PROBE_TASK, PROBE_LINGER_MS.
import { admitHostInput } from "../../hosts/durable/conversation_host/host_input.ts";
import { startHost } from "../../hosts/durable/conversation_host/orchestrator_host.ts";
import { context, isIdle, textsOf } from "../../hosts/durable/test_support/transcript_reader.ts";
import { waitingWorkReport } from "../../hosts/durable/waiting_work_report/waiting_work_report.ts";

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const storeFile = process.env.PROBE_STORE;
if (storeFile === undefined) throw new Error("PROBE_STORE is required");
const task =
	process.env.PROBE_TASK ??
	"Add the squares of the integers 1 to 200 one at a time. Write one line for each running total, then answer with the final sum in one short sentence, and end with the word DONE.";
const lingerMs = Number(process.env.PROBE_LINGER_MS ?? 180_000);

const { harness, orchestratorId } = await startHost({
	storeFile,
	model: process.env.PROBE_MODEL ?? "ollama/deepseek-v4-pro:0813",
	teamLeadModel: process.env.PROBE_TEAM_LEAD_MODEL ?? "ollama/glm-5.4",
});
log(`host started: store=${storeFile} orchestrator=${orchestratorId}`);
await admitHostInput(
	harness,
	orchestratorId,
	`Spawn one team_lead with the agents tool (blocking false) and this message: "TASK: ${task}" After the tool call, answer only: Delegated.`,
	"waiting-work-delegate-1",
);

const deadline = Date.now() + 300_000;
let delegated = false;
while (Date.now() < deadline) {
	const assistant = await textsOf(harness, orchestratorId, "assistant");
	const reported = (await textsOf(harness, orchestratorId, "user")).some((text) => text.startsWith("[Agent result]"));
	if (!delegated && assistant.includes("Delegated.")) {
		delegated = true;
		log("DELEGATED");
	}
	if (reported && assistant.length >= 2 && (await isIdle(harness, orchestratorId))) {
		await sleep(3000);
		log("SETTLED");
		log(`in-process report: ${JSON.stringify(waitingWorkReport(storeFile))}`);
		break;
	}
	await sleep(200);
}
if (Date.now() >= deadline) console.error("TIMEOUT: the report never settled");
await sleep(lingerMs);
await harness.close(context);
