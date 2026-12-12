// A host process that a test kills with SIGKILL. Run with: node killable_host_process.ts <storeFile> <scenario>
// It runs the scripted model on the SQLite store file, drives one scenario to its stop point, prints `READY <orchestratorId>`,
// and then waits to be killed. Scenarios:
//   team-lead-working  a team lead holds its answer; the orchestrator is idle after "Delegated."
//   report-in-flight   the team lead finished; the orchestrator holds its answer to the "[Agent result]" report
//   all-done           the team lead reported and the orchestrator answered; everything is idle
//   input-answered     a host input with requestId "kill-input-1" was answered; nothing else ran
import { admitHostInput } from "../conversation_host/host_input.ts";
import { startHost } from "../conversation_host/orchestrator_host.ts";
import { DELEGATE_PHRASE, SCRIPTED_MODEL, scriptedModel, TASK_INTRO } from "./scripted_model.ts";
import { isIdle, textsOf, waitUntil } from "./transcript_reader.ts";

const [storeFile, scenario] = process.argv.slice(2);
if (storeFile === undefined || scenario === undefined) {
	console.error("usage: killable_host_process.ts <storeFile> <scenario>");
	process.exit(64);
}

const model = scriptedModel();
if (scenario === "team-lead-working") model.holdTeamLead();
if (scenario === "report-in-flight") model.holdOrchestratorReport();

const { harness, orchestratorId } = await startHost({ storeFile, model: SCRIPTED_MODEL, models: model.models });
const users = () => textsOf(harness, orchestratorId, "user");
const answers = () => textsOf(harness, orchestratorId, "assistant");

async function delegateOnce(): Promise<void> {
	if ((await users()).some((text) => text.includes(DELEGATE_PHRASE))) return;
	await admitHostInput(harness, orchestratorId, `Please ${DELEGATE_PHRASE} now`, "kill-delegate-1");
}

async function reach(label: string, check: () => Promise<boolean>): Promise<void> {
	const reached = await waitUntil(check, (value) => value, 20_000);
	if (!reached) {
		console.error(`TIMEOUT: ${scenario} never reached ${label}`);
		process.exit(3);
	}
}

if (scenario === "team-lead-working") {
	await delegateOnce();
	await reach("a working team lead", async () => model.calls.some((call) => call.lastText.startsWith(TASK_INTRO)));
	await reach("Delegated.", async () => (await answers()).includes("Delegated."));
} else if (scenario === "report-in-flight") {
	await delegateOnce();
	await reach("the report in the orchestrator's run", async () => model.calls.some((call) => call.lastText.startsWith("[Agent result]")));
} else if (scenario === "all-done") {
	await delegateOnce();
	await reach("the answered report", async () => (await answers()).includes("Report received.") && (await isIdle(harness, orchestratorId)));
} else if (scenario === "input-answered") {
	await admitHostInput(harness, orchestratorId, "pre-kill input", "kill-input-1");
	await reach("the answer", async () => (await answers()).includes("Heard: pre-kill input") && (await isIdle(harness, orchestratorId)));
} else {
	console.error(`unknown scenario ${scenario}`);
	process.exit(64);
}

// A moment for any stray work to start, so the kill meets a settled process.
await new Promise((resolve) => setTimeout(resolve, 300));
console.log(`READY ${orchestratorId}`);
setInterval(() => {}, 1000);
