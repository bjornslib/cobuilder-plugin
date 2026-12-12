// Probe: a Durable team lead runs its tools on a second machine through pi-env. The Durable host runs here, on this machine.
// `remoteEnv` is the env of the host: Durable builds it for each tool call, so each call reaches the second machine.
// The team lead runs a shell tool and a file edit, and then the probe drops the link while `sleep 60` runs (see link_drop_check.ts).
// Steps: `node durable_lead_remote_tools.ts --scan-host-key`, then `--accept-host-key <fingerprint>`, then the run itself. See run.md.
// Env: PROBE_MACHINE (the ssh name of the second machine, default lightning), PROBE_MACHINE_USER, PROBE_MODEL (default ollama/deepseek-v4-pro:0813),
// PROBE_TEAM_LEAD_MODEL (default ollama/glm-5.4), PROBE_DROP (stop or kill, default stop). OLLAMA_API_KEY is read from the second machine when unset.
import { execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { Harness, LiveDoc, createRegistry, type ConversationId } from "@earendil-works/pi-durable";
import { CodingTools } from "@earendil-works/pi-durable/tools";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { type Connection, acceptHostKey, RemoteExecutionEnv, scanHostKey, sshConnection, type SshTarget } from "@earendil-works/pi-env";
import { createAgents } from "@howaboua/pi-durable-agents";
import { admitHostInput } from "../../hosts/durable/conversation_host/host_input.ts";
import { modelRef, realModels } from "../../hosts/durable/conversation_host/orchestrator_model.ts";
import { type DropMode, checkLinkDrop, judgeRunLog } from "./link_drop_check.ts";

/** The working directory of every tool call on the second machine. The probe makes it before the team lead starts. */
export const REMOTE_CWD = "/tmp/priority-dev-remote-coding";
const KNOWN_HOSTS_FILE = join(dirname(fileURLToPath(import.meta.url)), "known_hosts");

type Machine = { host: string; user: string };

function sshTarget(machine: Machine): SshTarget {
	return { host: machine.host, user: machine.user, knownHostsFile: KNOWN_HOSTS_FILE, hostKeyAlias: `pi-env-${machine.host}` };
}

/** One lazy connection for each machine. Durable asks for an env at each tool call, and the calls share the connection and its daemon. */
const connections = new Map<string, Connection>();

/** The env of a Durable team lead on `machine`. It opens no connection until its first operation. */
export function remoteEnv(machine: Machine): RemoteExecutionEnv {
	const key = `${machine.user}@${machine.host}`;
	let connection = connections.get(key);
	if (connection === undefined) {
		connection = sshConnection(sshTarget(machine)).connection;
		connections.set(key, connection);
	}
	return new RemoteExecutionEnv({ connection, id: `pi-env:${machine.host}`, cwd: REMOTE_CWD });
}

const ORCHESTRATOR_INSTRUCTIONS =
	"You are the orchestrator. To delegate work, call the `agents` tool once with exactly these fields: " +
	'action "spawn", agent_type "team_lead", label (a short name), message (the task), blocking false. ' +
	"Do not call `agents` with any other action. When an [Agent result] report arrives, answer it in one short sentence.";
const TEAM_LEAD_INSTRUCTIONS =
	"You are a team lead. Do the steps of your task in order with your tools. Run each step once, and answer with the result in one short sentence.";

/** A Durable host on a SQLite store. Its team leads get the coding tools, and each tool call runs through `remoteEnv(machine)`. */
async function startRemoteLeadHost(machine: Machine, storeFile: string, model: string, teamLeadModel: string) {
	const [orchestratorModel, leadModel] = [modelRef(model), modelRef(teamLeadModel)];
	const agents = createAgents({
		profiles: {
			team_lead: {
				description: "A team lead that does one delegated task with coding tools on a second machine.",
				agent: { model: leadModel, instructions: TEAM_LEAD_INSTRUCTIONS, extensions: [CodingTools] },
			},
		},
	});
	const registry = createRegistry();
	registry.install(CodingTools);
	registry.install(agents.extension);
	const storage = await openNodeSqliteStorage(storeFile);
	const models = realModels([orchestratorModel, leadModel]);
	const harness = await Harness.open(storage, { models, registry, env: () => remoteEnv(machine) }, BACKGROUND_CONTEXT);
	agents.bind(harness, storage);
	const root = await harness.root(BACKGROUND_CONTEXT, { agent: { model: orchestratorModel, extensions: [agents.extension], instructions: ORCHESTRATOR_INSTRUCTIONS } });
	harness.resume();
	return { harness, orchestratorId: String(root.id) };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function messagesOf(harness: Harness, id: string) {
	const conversation = await harness.conversation(Number(id) as ConversationId, BACKGROUND_CONTEXT);
	return (await conversation?.context(BACKGROUND_CONTEXT))?.messages ?? [];
}

const textOf = (content: unknown): string => (typeof content === "string" ? content : Array.isArray(content) ? content.map((block: { text?: string }) => block.text ?? "").join("") : "");

/** The id of the team lead: the `target` of the spawn result in the orchestrator transcript. */
async function teamLeadOf(harness: Harness, orchestratorId: string): Promise<string | undefined> {
	for (const message of await messagesOf(harness, orchestratorId)) {
		const target = message.role === "toolResult" ? /"target":"?(\d+)/.exec(textOf(message.content))?.[1] : undefined;
		if (target !== undefined) return target;
	}
	return undefined;
}

/** True when the team lead has no run going and has answered. A failed model call ends a run silently, so the reason of a failure throws. */
async function leadFinished(harness: Harness, id: string): Promise<boolean> {
	const live = await harness.snapshot(LiveDoc, Number(id) as ConversationId, BACKGROUND_CONTEXT);
	if (live?.runFailure !== undefined) throw new Error(`team lead run failed: ${live.runFailure.reason}: ${live.runFailure.detail ?? ""}`.slice(0, 300));
	const answered = (await messagesOf(harness, id)).some((message) => message.role === "assistant" && textOf(message.content).length > 0 && message.stopReason !== "toolUse");
	return live?.run === undefined && answered;
}

/** The ollama key lives on the second machine only. Read it into this process, and never write it anywhere. */
function loadOllamaKey(machineName: string): void {
	if (process.env.OLLAMA_API_KEY) return;
	const line = execFileSync("ssh", ["-o", "BatchMode=yes", machineName, "grep ^OLLAMA_API_KEY= ~/priority-dev-vision/.env"], { encoding: "utf8" });
	process.env.OLLAMA_API_KEY = line.trim().replace(/^OLLAMA_API_KEY=/, "").replace(/^["']|["']$/g, "");
}

async function runProbe(machine: Machine): Promise<number> {
	const lines: string[] = [];
	const log = (text: string) => {
		const line = `${new Date().toISOString()} ${text}`;
		lines.push(line);
		console.log(line);
	};
	const model = process.env.PROBE_MODEL ?? "ollama/deepseek-v4-pro:0813";
	const teamLeadModel = process.env.PROBE_TEAM_LEAD_MODEL ?? "ollama/glm-5.4";
	const mode: DropMode = process.env.PROBE_DROP === "kill" ? "kill" : "stop";
	loadOllamaKey(machine.host); // the ssh host name is the name of the second machine
	const env = remoteEnv(machine);
	log(`probe started: machine=${machine.host} user=${machine.user} host-process-machine=${hostname()} model=${model} teamLeadModel=${teamLeadModel} drop=${mode}`);

	const file = `${REMOTE_CWD}/hello.txt`;
	const nonce = Math.random().toString(36).slice(2, 10);
	await env.createDir(REMOTE_CWD, { recursive: true }, BACKGROUND_CONTEXT);
	await env.remove(file, { force: true }, BACKGROUND_CONTEXT);
	const task =
		`Do these steps in order with your tools. 1. bash: run \`hostname; uname -sr\`. 2. write: create ${file} holding exactly the one line "alpha ${nonce}". ` +
		`3. edit: in ${file}, replace "alpha" with "beta". 4. read: read ${file}. Then answer in one short sentence.`;
	const { harness, orchestratorId } = await startRemoteLeadHost(machine, join(await mkdtemp(join(tmpdir(), "remote-lead-")), "store.sqlite"), model, teamLeadModel);
	await admitHostInput(harness, orchestratorId, `Spawn one team_lead with the agents tool (blocking false) and this message: "TASK: ${task}" After the tool call, answer only: Delegated.`, "remote-delegate-1");

	const deadline = Date.now() + 300_000;
	let lead: string | undefined;
	while (Date.now() < deadline && !(lead !== undefined && (await leadFinished(harness, lead)))) {
		lead ??= await teamLeadOf(harness, orchestratorId);
		await sleep(500);
	}
	if (lead === undefined) throw new Error("the orchestrator never spawned a team lead");
	const messages = await messagesOf(harness, lead);
	for (const message of messages) {
		if (message.role === "toolResult") console.log(`  [team lead ${message.toolName}] error=${message.isError} ${textOf(message.content).replaceAll("\n", "\\n").slice(0, 200)}`);
	}
	const shell = messages.find((message) => message.role === "toolResult" && message.toolName === "bash");
	if (shell?.role === "toolResult") {
		const code = shell.isError ? Number(/code (\d+)/.exec(textOf(shell.content))?.[1] ?? 1) : 0;
		log(`shell tool result: exit=${code} stdout=${textOf(shell.content).trim().replaceAll("\n", " | ")}`);
	}
	const readBack = await env.readTextFile(file, BACKGROUND_CONTEXT);
	log(`file edit read back: path=${file} matches=${readBack.ok && readBack.value.trim() === `beta ${nonce}`}`);
	await harness.close(BACKGROUND_CONTEXT);

	await checkLinkDrop({ env, machineName: machine.host, mode, log });
	const verdict = judgeRunLog(lines);
	log(`verdict: ${JSON.stringify(verdict)}`);
	return verdict.shellToolRan && verdict.fileEdited && verdict.linkDropOutcome !== "not_observed" ? 0 : 1;
}

/** The one-time trust step for the host key of the second machine. Showing a fingerprint is not authentication: the owner compares it with one from another route, then accepts it. */
async function trustMachineKey(machine: Machine, accept: string | undefined): Promise<void> {
	const { lines, fingerprints } = await scanHostKey(sshTarget(machine));
	console.log(fingerprints.join("\n"));
	if (accept === undefined) return;
	if (!fingerprints.some((fingerprint) => fingerprint.includes(accept))) throw new Error(`no scanned key has the fingerprint ${accept}`);
	await acceptHostKey(sshTarget(machine), lines);
	console.log(`accepted: ${KNOWN_HOSTS_FILE}`);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const machine = { host: process.env.PROBE_MACHINE ?? "lightning", user: process.env.PROBE_MACHINE_USER ?? "s_01k9xgh7h66t2p78ew1t90t100" };
	const scan = process.argv.indexOf("--scan-host-key");
	const accept = process.argv.indexOf("--accept-host-key");
	if (scan >= 0 || accept >= 0) await trustMachineKey(machine, accept >= 0 ? process.argv[accept + 1] : undefined);
	else process.exitCode = await runProbe(machine);
	process.exit(process.exitCode ?? 0);
}
