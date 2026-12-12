// Probe: a host kill keeps every report. The probe starts a real child host on a SQLite store file, sends SIGKILL while the team lead
// works, restarts the host on the same store file, and counts the "[Agent result]" inputs of the orchestrator.
// Env: OLLAMA_API_KEY (for ollama/ models), PROBE_MODEL (default ollama/deepseek-v4-pro:0813), PROBE_TEAM_LEAD_MODEL (default ollama/glm-5.4),
// PROBE_STORE (default: a fresh temp file), PROBE_TASK (the task of the team lead), PROBE_KILL_DELAY_MS (default 1500),
// PROBE_MODELS_MODULE (a module that exports probeModels(); an offline seam, see hosts/durable/test_support/probe_models.ts).
// Run with `--host` to start the child role; the probe does that itself.
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LiveDoc, type ConversationId, type Harness } from "@earendil-works/pi-durable";
import { admitHostInput } from "../../hosts/durable/conversation_host/host_input.ts";
import { startHost } from "../../hosts/durable/conversation_host/orchestrator_host.ts";
import type { ProbeModels } from "../../hosts/durable/test_support/probe_models.ts";
import { context, isIdle, textsOf } from "../../hosts/durable/test_support/transcript_reader.ts";

const at = () => new Date().toISOString();
const log = (line: string) => console.log(`${at()} ${line}`);
const clip = (text: string, size = 160) => (text.length > size ? `${text.slice(0, size)}...` : text).replaceAll("\n", "\\n");
const isReport = (text: string) => text.startsWith("[Agent result]");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const modelName = process.env.PROBE_MODEL ?? "ollama/deepseek-v4-pro:0813";
const teamLeadModel = process.env.PROBE_TEAM_LEAD_MODEL ?? "ollama/glm-5.4";
const task =
	process.env.PROBE_TASK ??
	"Add the squares of the integers 1 to 120 one at a time. Write one line for each running total, then answer with the final sum in one short sentence, and end with the word DONE.";
const killDelayMs = Number(process.env.PROBE_KILL_DELAY_MS ?? 1500);
const modelsModule = process.env.PROBE_MODELS_MODULE;

// The module path is chosen at run time by PROBE_MODELS_MODULE, so a static import cannot name it.
const offline: ProbeModels | undefined =
	modelsModule === undefined ? undefined : ((await import(pathToFileURL(modelsModule).href)) as { probeModels(): ProbeModels }).probeModels();

/** Log each chat request that this process sends: the model, and what the newest message of the request says. */
function logChatRequests(label: string, requests: string[]): void {
	const original = globalThis.fetch;
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		if (String(input).endsWith("/chat/completions") && typeof init?.body === "string") {
			const body = JSON.parse(init.body) as { model?: string; messages?: { role: string; content?: unknown }[] };
			const last = [...(body.messages ?? [])].reverse().find((message) => message.role !== "system" && message.role !== "developer");
			const text = typeof last?.content === "string" ? last.content : JSON.stringify(last?.content ?? "");
			requests.push(body.model ?? "");
			log(`${label} request: model=${body.model} last=${last?.role} ${clip(text, 70)}`);
		}
		return original(input, init);
	}) as typeof fetch;
}

/** The reason of a failed model call in one conversation, or undefined. A failed call ends a run silently, so the probe reads it. */
async function runFailure(harness: Harness, id: string): Promise<string | undefined> {
	const live = await harness.snapshot(LiveDoc, Number(id) as ConversationId, context);
	return live?.runFailure === undefined ? undefined : `${live.runFailure.reason}: ${live.runFailure.detail ?? ""}`.slice(0, 300);
}

/** The id of the team lead: the `target` of the spawn result in the orchestrator transcript. */
async function teamLeadOf(harness: Harness, orchestratorId: string): Promise<string | undefined> {
	const conversation = await harness.conversation(Number(orchestratorId) as ConversationId, context);
	const view = await conversation?.context(context);
	for (const message of view?.messages ?? []) {
		if (message.role !== "toolResult") continue;
		const text = message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
		const target = /"target":"?(\d+)/.exec(text)?.[1];
		if (target !== undefined) return target;
	}
	return undefined;
}

type Line = { stamp: string; role: string; text: string };

async function transcript(harness: Harness, id: string): Promise<Line[]> {
	const conversation = await harness.conversation(Number(id) as ConversationId, context);
	const view = await conversation?.context(context);
	return (view?.messages ?? []).map((message) => {
		const content = (message as { content: unknown }).content;
		const text =
			message.role === "assistant"
				? message.content.map((block) => (block.type === "text" ? block.text : block.type === "toolCall" ? `[toolCall ${block.name}]` : "")).join("")
				: typeof content === "string"
					? content
					: JSON.stringify(content);
		const stamp = "timestamp" in message ? new Date((message as { timestamp: number }).timestamp).toISOString() : "-";
		return { stamp, role: message.role, text };
	});
}

function printTranscript(title: string, lines: Line[]): void {
	log(`${title}:`);
	for (const line of lines) console.log(`  ${line.stamp} ${line.role}: ${clip(line.text)}`);
}

/** The orchestrator has answered the spawn and sits idle, and the team lead has its task and a run going. */
async function settledOrchestratorAndWorkingTeamLead(harness: Harness, orchestratorId: string, teamLead: string): Promise<boolean> {
	if (!(await isIdle(harness, orchestratorId)) || (await isIdle(harness, teamLead))) return false;
	return (await textsOf(harness, orchestratorId, "assistant")).some((text) => text.length > 0) && (await textsOf(harness, teamLead, "user")).length > 0;
}

// ---- Child role: one host process. It delegates the task, prints `WORKING <orchestratorId> <teamLeadId>` once the team lead works, and waits to be killed.
async function hostRole(storeFile: string): Promise<void> {
	logChatRequests("host", []);
	const { harness, orchestratorId } = await startHost({ storeFile, model: offline?.model ?? modelName, teamLeadModel: offline === undefined ? teamLeadModel : undefined, models: offline?.models });
	offline?.holdTeamLead();
	const prompt =
		offline?.delegatePrompt ??
		`Spawn one team_lead with the agents tool (blocking false) and this message: "TASK: ${task}" After the tool call, answer only: Delegated.`;
	await admitHostInput(harness, orchestratorId, prompt, "kill-delegate-1");
	log(`host input admitted: ${clip(prompt)}`);
	const deadline = Date.now() + 120_000;
	while (Date.now() < deadline) {
		const teamLead = await teamLeadOf(harness, orchestratorId);
		if (teamLead !== undefined && (await settledOrchestratorAndWorkingTeamLead(harness, orchestratorId, teamLead))) {
			await sleep(killDelayMs);
			if (await isIdle(harness, teamLead)) {
				console.error("TOO LATE: the team lead finished before the kill; give it a longer PROBE_TASK");
				process.exit(4);
			}
			console.log(`WORKING ${orchestratorId} ${teamLead}`);
			setInterval(() => {}, 1000);
			return;
		}
		const failure = (await runFailure(harness, orchestratorId)) ?? (teamLead === undefined ? undefined : await runFailure(harness, teamLead));
		if (failure !== undefined) {
			console.error(`run failed: ${failure}`);
			process.exit(2);
		}
		await sleep(50);
	}
	console.error("TIMEOUT: the team lead never started");
	process.exit(3);
}

type Killed = { orchestratorId: string; teamLeadId: string; killedBy: NodeJS.Signals | null; killedAt: string };

/** Start the child host, wait until the team lead works, and send SIGKILL to the child. */
function runAndKill(storeFile: string): Promise<Killed> {
	const script = fileURLToPath(import.meta.url);
	const child = spawn(process.execPath, [script, "--host"], { env: { ...process.env, PROBE_STORE: storeFile }, stdio: ["ignore", "pipe", "pipe"] });
	const exited = new Promise<NodeJS.Signals | null>((resolve) => child.once("exit", (_code, signal) => resolve(signal)));
	return new Promise((resolve, reject) => {
		let output = "";
		let killing = false;
		const onData = (chunk: Buffer) => {
			const text = chunk.toString();
			output += text;
			for (const line of text.split("\n").filter((entry) => entry.length > 0 && !entry.startsWith("WORKING"))) {
				if (!line.includes("ExperimentalWarning") && !line.includes("--trace-warnings")) console.log(`  [host process] ${line}`);
			}
			const working = /^WORKING (\S+) (\S+)$/m.exec(output);
			if (working?.[1] === undefined || working[2] === undefined) return;
			const [, orchestratorId, teamLeadId] = working;
			child.stdout?.off("data", onData);
			killing = true;
			const killedAt = at();
			child.kill("SIGKILL");
			void exited.then((killedBy) => resolve({ orchestratorId, teamLeadId, killedBy, killedAt }));
		};
		child.stdout?.on("data", onData);
		child.stderr?.on("data", onData);
		void exited.then((signal) => !killing && reject(new Error(`the host process ended before the team lead worked (signal ${signal}):\n${output}`)));
	});
}

// ---- Parent role: kill the child, restart the host in this process on the same store file, and read what the store kept.
async function probeRole(): Promise<void> {
	const storeFile = process.env.PROBE_STORE ?? join(await mkdtemp(join(tmpdir(), "host-kill-")), "store.sqlite");
	log(`probe: store=${storeFile} model=${offline?.model ?? modelName} teamLeadModel=${offline === undefined ? teamLeadModel : "(offline)"}`);
	const killed = await runAndKill(storeFile).catch((error: unknown) => {
		console.error(String(error));
		process.exit(2);
	});
	log(`host process killed: signal=${killed.killedBy} orchestrator=${killed.orchestratorId} teamLead=${killed.teamLeadId} sentAt=${killed.killedAt}`);

	const requests: string[] = [];
	logChatRequests("restarted host", requests);
	const restartedAt = at();
	const { harness, orchestratorId } = await startHost({ storeFile, model: offline?.model ?? modelName, teamLeadModel: offline === undefined ? teamLeadModel : undefined, models: offline?.models });
	log(`host restarted on the same store: orchestrator=${orchestratorId}`);

	const deadline = Date.now() + 180_000;
	while (Date.now() < deadline) {
		const lines = await transcript(harness, orchestratorId);
		const report = lines.findIndex((line) => line.role === "user" && isReport(line.text));
		if (report >= 0 && lines.slice(report + 1).some((line) => line.role === "assistant" && line.text.length > 0) && (await isIdle(harness, orchestratorId))) break;
		const failure = (await runFailure(harness, orchestratorId)) ?? (await runFailure(harness, killed.teamLeadId));
		if (failure !== undefined) {
			log(`run failed: ${failure}`);
			await harness.close(context);
			process.exit(2);
		}
		await sleep(100);
	}
	await sleep(3000); // a second report or a second answer would show here

	const orchestrator = await transcript(harness, orchestratorId);
	const teamLead = await transcript(harness, killed.teamLeadId);
	printTranscript("orchestrator transcript", orchestrator);
	printTranscript("team lead transcript", teamLead);
	const reports = (await textsOf(harness, orchestratorId, "user")).filter(isReport);
	const reportIndex = orchestrator.findIndex((line) => line.role === "user" && isReport(line.text));
	const perModel: Record<string, number> = {};
	for (const name of requests) perModel[name] = (perModel[name] ?? 0) + 1;
	const verdict = {
		killedBy: killed.killedBy,
		reportCount: reports.length,
		orchestratorResumed: orchestratorId === killed.orchestratorId && reportIndex >= 0 && orchestrator.slice(reportIndex + 1).some((line) => line.role === "assistant" && line.text.length > 0),
		teamLeadResumed:
			teamLead.filter((line) => line.role === "user" && line.text.startsWith("[Task from")).length === 1 &&
			teamLead.some((line) => line.role === "assistant" && line.text.length > 0) &&
			reports.length > 0 &&
			reports[0]?.includes(`"target":"${killed.teamLeadId}"`) === true,
		answeredAfterReport: reportIndex >= 0 && orchestrator.slice(reportIndex + 1).some((line) => line.role === "assistant" && line.text.length > 0),
		teamLeadTaskInputs: teamLead.filter((line) => line.role === "user" && line.text.startsWith("[Task from")).length,
		restartedAt,
		modelRequestsAfterRestart: perModel,
		finalAnswer: orchestrator.filter((line) => line.role === "assistant").at(-1)?.text,
	};
	log(`verdict: ${JSON.stringify(verdict)}`);
	await harness.close(context);
	const holds = verdict.killedBy === "SIGKILL" && verdict.reportCount === 1 && verdict.orchestratorResumed && verdict.teamLeadResumed && verdict.answeredAfterReport;
	process.exit(holds ? 0 : 1);
}

if (process.argv.includes("--host")) await hostRole(process.env.PROBE_STORE ?? "");
else await probeRole();
