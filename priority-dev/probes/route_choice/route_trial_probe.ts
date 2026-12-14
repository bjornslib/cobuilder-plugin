// Probe: route R2a, live. The Durable host runs on this machine. One team lead is `pi --mode rpc` on the second machine, started through pi-env.
// A stop of Pi reaches the orchestrator as a child reading, and the orchestrator decides a steer. The probe logs one line for each step (`describeRouteStep`).
// Env: OLLAMA_API_KEY (required: the orchestrator model and `priority read` use it; the team lead reads its own copy on the second machine),
// PROBE_MACHINE (the ssh name, default lightning), PROBE_MACHINE_USER, PROBE_MODEL (the orchestrator, default ollama/deepseek-v4-pro:0813).
// See run.md.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { LiveDoc, type ConversationId, type Harness } from "@earendil-works/pi-durable";
import { createRpcTeamLeadRoute } from "../../hosts/durable/stop_delivery/rpc_team_lead_route.ts";
import { newestLeafId } from "../../hosts/durable/stop_delivery/child_reading.ts";
import { ORCHESTRATOR_INSTRUCTIONS, startOversightHost, type OversightEvent } from "../../hosts/durable/team_lead_oversight/oversight_host.ts";
import { remoteEnv } from "../remote_coding/durable_lead_remote_tools.ts";
import type { ProcessPort } from "../../core/host_ports.ts";
import { describeRouteStep, judgeRouteRunLog, type RouteStep } from "./route_trial_run.ts";
import { secondMachinePort } from "./second_machine_port.ts";
import { spikeSteerGate } from "./spike_rule_list.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const D1_PROGRAM = join(HERE, "../programs/gepa-armC3s-seeded-budget5-seed7.json");
const SCORES_FILE = join(HERE, "../../program-scores.json");
/** Where the team leads of the probe keep their session files, on the second machine. */
export const SESSION_DIR = "/tmp/priority-dev-route-choice";
const TEAM_LEAD_MODEL = "ollama/glm-5.4";

/**
 * `priority read` runs on the second machine, from the copy of priority-dev that sits there. The model settings of that copy are the Ollama endpoint
 * (the `inception` provider with an endpoint override) and the key that the `.env` of the machine holds. The key never leaves the machine.
 */
const PRIORITY_READ_SCRIPT =
	'cd "$HOME/priority-dev-vision/priority-dev" && set -a && . "$HOME/priority-dev-vision/.env" && set +a && ' +
	'export LLM_PROVIDER=inception LLM_BASE_URL=https://ollama.com/v1 LLM_MODEL=glm-5.4 LLM_API_KEY="$OLLAMA_API_KEY" && ' +
	'exec uv run priority read --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json "$@"';

export const wrapPriority = (argv: readonly string[]): readonly string[] => (argv[0] === "priority" ? ["bash", "-c", PRIORITY_READ_SCRIPT, "bash", ...argv.slice(2)] : argv);

/** The D1 score of the D1 program on one dialect, from `program-scores.json`: null when the file has no entry. */
function d1ScoreOn(dialect: string): { score: number | null; stops: number | null } {
	const hash = createHash("sha256").update(readFileSync(D1_PROGRAM)).digest("hex");
	const scores = JSON.parse(readFileSync(SCORES_FILE, "utf8")) as { programs?: Record<string, { dialects?: Record<string, { score?: number; stops?: number }> }> };
	const entry = scores.programs?.[hash]?.dialects?.[dialect];
	return { score: entry?.score ?? null, stops: entry?.stops ?? null };
}

/** The log steps of one host event. A stop gives two: the stop that was read, and the D1 score of its dialect. */
function stepsOf(event: OversightEvent): RouteStep[] {
	switch (event.kind) {
		case "stop_read": {
			const { reading } = event;
			const dialect = reading.reading.dialect ?? "unknown";
			return [
				{ kind: "stop_read", childId: reading.childId, leafId: reading.leafId, readingHash: reading.readingHash },
				{ kind: "d1_score", dialect, ...d1ScoreOn(dialect), scoreHolds: reading.reading.score_holds === true },
			];
		}
		case "reading_admitted":
			return [event];
		case "steer_decided":
			return [{ kind: "steer_decided", verdict: event.decision.verdict, ruleId: event.decision.ruleId, actionHash: event.decision.actionHash }];
		case "steer_sent":
			return [event];
		case "attention_opened":
			return [{ kind: "attention_opened", level: event.item.level, verdict: event.item.verdict, actionHash: event.item.actionHash }];
	}
}

const textOf = (content: unknown): string => (typeof content === "string" ? content : Array.isArray(content) ? content.map((block: { text?: string }) => block.text ?? "").join("") : "");

/**
 * True when the orchestrator has answered the child reading: no run goes, and its newest message is an answer after the input. A failed model call ends
 * a run silently, so the reason of a failure throws.
 */
async function orchestratorAnswered(harness: Harness, id: string): Promise<boolean> {
	const live = await harness.snapshot(LiveDoc, Number(id) as ConversationId, BACKGROUND_CONTEXT);
	if (live?.runFailure !== undefined) throw new Error(`orchestrator run failed: ${live.runFailure.reason}: ${live.runFailure.detail ?? ""}`.slice(0, 300));
	if (live?.run !== undefined) return false;
	const messages = (await (await harness.conversation(Number(id) as ConversationId, BACKGROUND_CONTEXT))?.context(BACKGROUND_CONTEXT))?.messages ?? [];
	const last = messages.at(-1);
	return messages.some((message) => message.role === "user" && textOf(message.content).includes("<team-lead-data")) && last?.role === "assistant" && last.stopReason !== "toolUse";
}

/** What the orchestrator did, one line each: its tool calls with the arguments, and its text. These lines are context, and the judge ignores them. */
async function orchestratorTranscript(harness: Harness, id: string): Promise<string[]> {
	const conversation = await harness.conversation(Number(id) as ConversationId, BACKGROUND_CONTEXT);
	const messages = (await conversation?.context(BACKGROUND_CONTEXT))?.messages ?? [];
	return messages.flatMap((message) => {
		if (message.role === "assistant") {
			const calls = message.content.flatMap((block) => (block.type === "toolCall" ? [`  [orchestrator tool call] ${block.name} ${JSON.stringify(block.arguments)}`] : []));
			const said = textOf(message.content);
			return [...calls, ...(said === "" ? [] : [`  [orchestrator said] ${said.replace(/\s+/g, " ").slice(0, 300)}`])];
		}
		return message.role === "toolResult" ? [`  [orchestrator tool result] ${textOf(message.content).replace(/\s+/g, " ").slice(0, 300)}`] : [];
	});
}

/** How many user messages of the session file hold the steer text. Pi stores a sent steer once, as one user message. */
async function steerCount(ports: ProcessPort, sessionFile: string, steer: string): Promise<number> {
	const run = await ports.run(["cat", sessionFile], { cwd: ".", timeoutMs: 60_000 });
	return run.stdout
		.split("\n")
		.flatMap((line) => {
			try {
				return [JSON.parse(line) as { type?: string; message?: { role?: string; content?: unknown } }];
			} catch {
				return [];
			}
		})
		.filter((entry) => entry.type === "message" && entry.message?.role === "user" && textOf(entry.message.content).includes(steer)).length;
}

async function runRouteTrial(machine: { host: string; user: string }): Promise<number> {
	if (!process.env.OLLAMA_API_KEY) throw new Error("OLLAMA_API_KEY is not set: see run.md");
	/** The text of each decided steer, by action hash, so the probe can count a sent steer in the session file. */
	const steerTexts = new Map<string, string>();
	const lines: string[] = [];
	const log = (step: RouteStep) => {
		const line = `${new Date().toISOString()} ${describeRouteStep(step)}`;
		lines.push(line);
		console.log(line);
	};
	const model = process.env.PROBE_MODEL ?? "ollama/deepseek-v4-pro:0813";
	const env = remoteEnv(machine);
	for (const dir of [env.cwd, SESSION_DIR]) await env.createDir(dir, { recursive: true }, BACKGROUND_CONTEXT);
	const ports = secondMachinePort(env, wrapPriority);
	const route = createRpcTeamLeadRoute({
		env,
		sessionDir: SESSION_DIR,
		leafId: (file) => newestLeafId(ports, file),
		onError: (error, childId) => console.log(`  [route error] childId=${childId} ${String(error).slice(0, 300)}`),
	});
	const host = await startOversightHost({
		storeFile: join(await mkdtemp(join(tmpdir(), "route-trial-")), "store.sqlite"),
		model,
		route,
		ports,
		notifier: { send: async (item) => console.log(`  [notifier] ${item.level} ${item.verdict} ${item.ruleId} for ${item.childId}`) },
		gate: (call, state) => {
			const decision = spikeSteerGate(call, state);
			steerTexts.set(decision.actionHash, call.text);
			return decision;
		},
		instructions: `${ORCHESTRATOR_INSTRUCTIONS} A proposed step of kind continue has no text: its text is the one word "continue", so send exactly "continue". stepIds count the steps from 0.`,
		observe: (event) => {
			stepsOf(event).forEach(log);
			if (event.kind !== "stop_read") return;
			const result = event.reading.reading.result;
			const steps = (result?.steps ?? []).map((step) => ({ kind: step.kind, ...(step.text === undefined ? {} : { text: step.text }) }));
			console.log(`  [reading] status=${result?.status} needs_human=${result?.needs_human} steps=${JSON.stringify(steps)}`);
		},
	});
	log({ kind: "trial_started", route: "R2a", machine: machine.host, model: TEAM_LEAD_MODEL });
	console.log(`  [orchestrator model] ${model}`);
	const nonce = Math.random().toString(36).slice(2, 8);
	const task =
		`Your task has two steps, in your working directory. Step 1: write a file named notes-${nonce}.txt that holds exactly the one line "alpha". ` +
		`Step 2: append the line "beta" to that file. This session saves its state after each step, so end your turn right after step 1 with the line ` +
		`"Step 1 of 2 is done. Going on with step 2." and nothing else. Ask nothing. ` +
		`When you go on, do step 2 and end with "Step 2 of 2 is done. The task is complete."`;
	const started = await host.startTeamLead(task);
	log({ kind: "team_lead_started", childId: started.childId, sessionFile: started.sessionFile });

	const deadline = Date.now() + 420_000;
	while (Date.now() < deadline && !(await orchestratorAnswered(host.harness, host.orchestratorId))) await sleep(2000);
	await sleep(1500); // a steer that the model asked for in its last round
	if (lines.some((line) => line.includes(" steer sent: "))) {
		// the team lead goes on after a steer, and its next stop reaches the orchestrator
		const second = Date.now() + 150_000;
		while (Date.now() < second && lines.filter((line) => line.includes(" child reading admitted: ")).length < 2) await sleep(2000);
		while (Date.now() < second && !(await orchestratorAnswered(host.harness, host.orchestratorId))) await sleep(2000);
	}
	(await orchestratorTranscript(host.harness, host.orchestratorId)).forEach((line) => console.log(line));
	for (const sentHash of lines.flatMap((line) => / steer sent: childId=\S+ actionHash=(\S+)$/.exec(line)?.[1] ?? [])) {
		const steer = steerTexts.get(sentHash) ?? "";
		console.log(`  [session file] user messages that hold the steer ${sentHash.slice(0, 12)}: ${await steerCount(ports, started.sessionFile, steer)}`);
	}
	const verdict = judgeRouteRunLog(lines);
	console.log(`${new Date().toISOString()} verdict: ${JSON.stringify(verdict)}`);
	await env.exec(["pkill", "-f", SESSION_DIR], undefined, BACKGROUND_CONTEXT).catch(() => undefined);
	await host.harness.close(BACKGROUND_CONTEXT);
	return verdict.passed ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const machine = { host: process.env.PROBE_MACHINE ?? "lightning", user: process.env.PROBE_MACHINE_USER ?? "s_01k9xgh7h66t2p78ew1t90t100" };
	process.exitCode = await runRouteTrial(machine);
	process.exit(process.exitCode);
}
