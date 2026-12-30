import { posix } from "node:path";
import { randomUUID } from "node:crypto";
import { StringDecoder } from "node:string_decoder";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter, LeadSignal } from "../coding_harness/coding_harness.ts";
import { type RepoRef, repoOf } from "../repo_workspace/repo_goal.ts";
import { repoGitArgv, TOKEN_NAME } from "../repo_workspace/repo_git.ts";
import { cloneJob, ensureMirror, type GitRun, mirrorPath, repoUrl } from "../repo_workspace/repo_mirror.ts";
import { type LaunchOptions, teamLeadArgv } from "../secret_sharing/team_lead_launch.ts";
import { secretNames } from "../secret_sharing/secret_vault.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import type { LeadProcess, TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";
import { answerBoardCall } from "./board_dialog.ts";
import { type LeadMeter, leadMeter } from "./lead_meter.ts";
import { newestLeafId } from "./child_reading.ts";
import { endProcesses, killMarked } from "./lead_processes.ts";
import { checkModel } from "./model_check.ts";
import { queueStop, type StopHandlers } from "./stop_queue.ts";
import { NoRestartError, type TeamLeadRecord, type TeamLeadRoute } from "./team_lead_route.ts";

type StartOptions = Parameters<TeamLeadRoute["start"]>[1];
type SteerAnswer = "queued" | "refused";

/** The mirrors of the repos that goals name: the folder that holds them on the team lead machine, its port, and a check for a path there. */
export type ReposSetting = { reposRoot: string; ports: ProcessPort; exists(path: string): Promise<boolean> };

export type RouteOptions = {
	machine: TeamLeadMachine;
	/** The coding harness of each team lead: its program, its lead command, its signals, and its session files. */
	codingHarness: CodingHarnessAdapter;
	/** The model of each team lead that starts, unless its extra arguments name one. A restart keeps the model of the start. Omitted or `""`: no model flags. */
	model?: string;
	sessionDir: string;
	jobsRoot?: string;
	/** Start each team lead with only its named secrets and the model key. Omitted: the lead command of `codingHarness`. */
	launch?: LaunchOptions;
	/** The arguments after the lead command of a team lead that starts with no `launch`, such as a provider flag. With `launch`, its `piArgs` hold them. */
	extraArgs?: string[];
	/** Gets the error of a stop that the handler or the newest leaf read failed, and the id of the team lead. That stop is lost; the next one still runs. */
	onError?(error: unknown, childId: string): void;
	/** The repos root on the team lead machine, which holds the host's mirrors, for a goal that names `repo:owner/name`. That team lead gets its own clone of the repo, and it needs `launch` with a sandbox. */
	repos?: { reposRoot: string };
};

/** One team lead. `token` names its live process, so that a replaced process can no longer speak for it. A lead with `noRestart` never starts again. `model` and `subAgentModel` are the ones chosen at its start. */
type Lead = { sessionFile: string; workDir: string; secrets: string[]; noRestart?: string; model: string | undefined; subAgentModel: string | undefined; process: LeadProcess | undefined; token: object; turnRunning: boolean; restarting?: boolean; steers: ((answer: SteerAnswer) => void)[]; stops: Promise<void>; meter: LeadMeter };

/** The state of one route: its options, its team leads, the stop handlers, and the board. A `closing` route starts no process and writes to none. */
type Hub = { options: RouteOptions; leads: Map<string, Lead>; handlers: StopHandlers; board: TeamLeadBoard | undefined; closing: boolean; exit?: (exit: { childId: string }) => void | Promise<void> };

/** Where the team leads of a route with no jobs folder keep their session files, on their machine. */
export const DEFAULT_SESSION_DIR = "/tmp/priority-dev-route-choice";

const GIT_TIMEOUT_MS = 600_000;

function refuseSteers(lead: Lead): void {
	for (const answer of lead.steers.splice(0)) answer("refused");
}

function report(hub: Hub, error: unknown, childId: string): void {
	try {
		hub.options.onError?.(error, childId);
	} catch {
		// the hook of the host failed: the work of this team lead still goes on
	}
}

function onEvent(hub: Hub, childId: string, lead: Lead, signal: LeadSignal): void {
	lead.meter.signal(signal);
	if (signal.kind === "run_started") lead.turnRunning = true;
	else if (signal.kind === "stopped") {
		lead.turnRunning = false;
		const newestLeaf = () => newestLeafId(hub.options.machine.ports, lead.sessionFile, hub.options.codingHarness.session);
		lead.stops = queueStop(lead.stops, { childId, newestLeaf, handlers: hub.handlers, report: (error) => report(hub, error, childId) });
	} else if (signal.kind === "steer_answered") lead.steers.shift()?.(signal.answer);
}

/** The argv of one team lead process. A lead with no sandbox and its own job folder is told to load the board extension. */
function leadArgv(options: RouteOptions, lead: Lead): string[] {
	const { codingHarness } = options;
	const model = lead.model ?? "";
	if (options.launch === undefined) {
		// No secrets, no sandbox, no board: the agent folder is read only for a board file, and this lead has none.
		const command = codingHarness.leadCommand({ sessionFile: lead.sessionFile, agentDir: "", model, extraArgs: options.extraArgs ?? [], sandboxed: false, board: false });
		return [codingHarness.program, ...command.args];
	}
	return teamLeadArgv({ ...options.launch, names: lead.secrets, sessionFile: lead.sessionFile, workDir: lead.workDir, boardExtension: options.jobsRoot !== undefined, codingHarness, model, subAgentModel: lead.subAgentModel });
}

/** Start the coding harness on the session file of `lead`. Signals come only from the newest process of the lead. */
async function launch(hub: Hub, childId: string, lead: Lead): Promise<LeadProcess> {
	const { options } = hub;
	const { codingHarness } = options;
	const token = {};
	lead.token = token;
	lead.turnRunning = false;
	const running = Promise.withResolvers<LeadProcess>();
	let exited = false;
	const write = async (line: string) => {
		const process = await running.promise;
		if (exited || hub.closing || lead.token !== token) return false;
		process.write(line);
		return true;
	};
	const onError = (error: unknown) => report(hub, error, childId);
	const decoder = new StringDecoder("utf8");
	let rest = "";
	const onStdout = (bytes: Uint8Array) => {
		if (lead.token !== token) return;
		rest += decoder.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
		const lines = rest.split("\n");
		rest = lines.pop() ?? "";
		for (const line of lines) {
			const signal = codingHarness.signalOf(line);
			if (signal === undefined) continue;
			onEvent(hub, childId, lead, signal);
			if (signal.kind === "board_call") answerBoardCall(signal, { board: hub.board, childId, answerLine: codingHarness.boardAnswerLine, write, onError }).catch(onError);
		}
	};
	const process = await options.machine.open({
		cwd: lead.workDir,
		argv: leadArgv(options, lead),
		onStdout,
	});
	if (hub.closing) {
		process.close();
		throw new Error(`The host stops, so team lead ${childId} did not start`);
	}
	running.resolve(process);
	const ended = (real: boolean) => {
		exited = true;
		if (lead.token !== token) return;
		lead.process = undefined;
		lead.turnRunning = false;
		refuseSteers(lead);
		lead.meter.gone();
		// A lost link rejects `exited`: the team lead may live. A stop or a restart of the host ends a process on purpose.
		if (real && !hub.closing && !lead.restarting) void Promise.resolve(hub.exit?.({ childId })).catch(onError);
	};
	process.exited.then(
		() => ended(true),
		() => ended(false),
	);
	lead.process = process;
	lead.meter.opened();
	return process;
}

/** Make or update the host's mirror of `repo`, then make this job's own clone on `pl/<childId>`. Each git command runs in a sandbox. */
async function prepareRepo(setting: { repos: ReposSetting; launch: LaunchOptions }, o: { repo: RepoRef; childId: string; sessionFile: string; workDir: string }): Promise<void> {
	const { repos, launch: sandboxed } = setting;
	const mirror = mirrorPath(repos.reposRoot, o.repo);
	const gitAs = (use: "mirror" | "job"): GitRun => async (args) => {
		const argv = repoGitArgv({ launch: sandboxed, sessionFile: o.sessionFile, reposRoot: repos.reposRoot, mirror, args, use });
		const run = await repos.ports.run(argv, { cwd: ".", timeoutMs: GIT_TIMEOUT_MS });
		return { code: run.exitCode, stdout: run.stdout, stderr: run.stderr };
	};
	const { defaultBranch } = await ensureMirror(gitAs("mirror"), { reposRoot: repos.reposRoot, repo: o.repo, exists: (path) => repos.exists(path) });
	await cloneJob(gitAs("job"), { mirror, workDir: o.workDir, branch: `pl/${o.childId}`, defaultBranch, url: repoUrl(o.repo) });
}

/** The job folder of a team lead, when it has one, and the folder that its coding harness runs in. */
function jobFolders(options: RouteOptions, childId: string): { jobDir: string | undefined; workDir: string } {
	const jobDir = options.jobsRoot === undefined ? undefined : posix.join(options.jobsRoot, childId);
	return { jobDir, workDir: jobDir === undefined ? options.machine.folder : posix.join(jobDir, "work") };
}

/** The repos setting of a route on `machine`: git and the mirror checks run through the port of the machine. */
function reposOn(reposRoot: string, machine: TeamLeadMachine): ReposSetting {
	return { reposRoot, ports: machine.ports, exists: async (path) => (await machine.ports.run(["test", "-e", path], { cwd: ".", timeoutMs: 60_000 })).exitCode === 0 };
}

/** The model that the host chooses now for a team lead, or undefined when it names none. */
function hostModel(options: RouteOptions): string | undefined {
	const extraArgs = (options.launch === undefined ? options.extraArgs : options.launch.piArgs) ?? [];
	return options.codingHarness.modelOf(options.model ?? "", extraArgs) || undefined;
}

/** The sub agent model that a team lead of this route gets: none with no sandbox, where the lead has no agent folder of its own for the files. */
function subAgentModelOf(options: RouteOptions, chosen: string | undefined): string | undefined {
	return options.launch?.sandbox === undefined ? undefined : chosen || undefined;
}

/** Throws unless the list of the coding harness holds `model`. Its sub agents take the model of the lead for any other one, with no notice. */
async function checkSubAgentModel(options: RouteOptions, model: string | undefined, names: string[]): Promise<void> {
	if (model === undefined) return;
	await checkModel({ ports: options.machine.ports, codingHarness: options.codingHarness, model, launch: options.launch, names, harnessListOnly: true });
}

/** The model of a restart, once a model list holds it: the saved one, else the one of the host. */
async function restartModel(options: RouteOptions, childId: string, lead: Lead): Promise<string | undefined> {
	const model = lead.model ?? hostModel(options);
	if (model === undefined) return undefined;
	if (lead.model === undefined) console.warn(`Team lead ${childId} has no saved model, so it takes the model of the host: ${model}`);
	await checkModel({ ports: options.machine.ports, codingHarness: options.codingHarness, model, launch: options.launch, names: lead.secrets });
	return model;
}

/** End each process cleanly, then kill what a team lead left. Only a launched team lead has the mark. */
async function closeRoute(hub: Hub): Promise<void> {
	hub.closing = true;
	await endProcesses([...hub.leads.values()].flatMap((lead) => lead.process ?? []));
	if (hub.options.launch === undefined || hub.leads.size === 0) return;
	const childIds = [...hub.leads.keys()];
	await killMarked(hub.options.machine.ports, childIds).catch((error: unknown) => report(hub, error, childIds.join(", ")));
}

function newLead(o: Pick<Lead, "sessionFile" | "workDir" | "secrets" | "noRestart" | "model" | "subAgentModel">): Lead {
	return { ...o, process: undefined, token: {}, turnRunning: false, steers: [], stops: Promise.resolve(), meter: leadMeter() };
}

async function startLead(hub: Hub, task: string, startOptions: StartOptions): ReturnType<TeamLeadRoute["start"]> {
	const { options } = hub;
	const childId = `team-lead-${randomUUID()}`;
	const secrets = startOptions?.secrets ?? secretNames(task);
	const chosen = startOptions?.model;
	// Before anything is made, so that a refused model starts nothing.
	if (chosen !== undefined) await checkModel({ ports: options.machine.ports, codingHarness: options.codingHarness, model: chosen, launch: options.launch, names: secrets });
	const subAgentModel = subAgentModelOf(options, startOptions?.subAgentModel);
	await checkSubAgentModel(options, subAgentModel, secrets);
	const { jobDir, workDir } = jobFolders(options, childId);
	const sessionDir = jobDir === undefined ? options.sessionDir : posix.join(jobDir, "session");
	if (jobDir !== undefined) {
		await options.machine.makeFolder(workDir);
		await options.machine.makeFolder(sessionDir);
	}
	const sessionFile = options.codingHarness.sessionFile(sessionDir, childId);
	const repoSetting = options.repos === undefined || options.launch === undefined ? undefined : { repos: reposOn(options.repos.reposRoot, options.machine), launch: options.launch };
	const repo = repoSetting === undefined ? undefined : repoOf(task);
	const lead = newLead({ sessionFile, workDir, secrets: repo === undefined ? secrets : [...new Set([...secrets, TOKEN_NAME])], model: chosen ?? hostModel(options), subAgentModel });
	if (repoSetting !== undefined && repo !== undefined) await prepareRepo(repoSetting, { repo, childId, sessionFile, workDir });
	const process = await launch(hub, childId, lead);
	hub.leads.set(childId, lead);
	const started = { childId, sessionFile, secrets: lead.secrets, model: lead.model, ...(subAgentModel === undefined ? {} : { subAgentModel }) };
	await startOptions?.onStarted?.(started);
	const note = startOptions?.note;
	process.write(options.codingHarness.taskLine(note === undefined ? task : `${task}\n\n${note}`));
	return started;
}

/**
 * Route R2a. Each team lead is one process of the coding harness on the second machine, started through `machine.open`.
 * A stop is the `stopped` signal on stdout. A steer is one steer line on stdin, and the steer is answered when the harness answers with a `steer_answered` signal.
 * A restart starts a new process on the same session file, on the models of the start, and sends no task. It starts nothing when no model list holds one of them. `adopt` takes the stored record of a lead of an earlier host run, with no process.
 * A restart of a launched lead first kills each process that holds its mark, and starts nothing when that search fails. `close` ends each input, kills after 10 seconds, and then kills what is left.
 * With `launch`, each team lead starts through `teamLeadArgv`, with the secrets that `start` names, or else those that its task names as `secret:NAME`, and keeps them at a restart.
 * A board call of a team lead is answered on the pipe that asked, and only while that process lives.
 * With `repos`, a task that names `repo:owner/name` gets its own clone of that repo on `pl/<childId>`, before its process starts. Git and the mirror checks run on the team lead machine.
 */
export function createRpcTeamLeadRoute(options: RouteOptions): TeamLeadRoute {
	if (options.launch?.sandbox !== undefined && options.jobsRoot === undefined) throw new Error("A sandbox needs jobsRoot so each team lead has its own folders");
	if (options.repos !== undefined && options.launch?.sandbox === undefined) throw new Error("A repos setting needs a sandboxed launch: git runs only inside a sandbox");
	const hub: Hub = { options, leads: new Map(), handlers: {}, board: undefined, closing: false };
	return {
		start: (task, startOptions) => startLead(hub, task, startOptions),
		onStop(next) {
			hub.handlers.stop = next;
		},
		onUnreadStop(next) {
			hub.handlers.unread = next;
		},
		onExit(handler) {
			hub.exit = handler;
		},
		onBoard(board) {
			hub.board = board;
		},
		async steer(childId, text) {
			const lead = hub.leads.get(childId);
			if (lead?.process === undefined) return "refused";
			const answer = new Promise<SteerAnswer>((resolve) => lead.steers.push(resolve));
			lead.process.write(hub.options.codingHarness.steerLine(text));
			return answer;
		},
		async restart(childId) {
			const lead = hub.leads.get(childId);
			if (lead === undefined) throw new Error(`Unknown team lead ${childId}`);
			if (lead.noRestart !== undefined) throw new NoRestartError(lead.noRestart);
			// Before the old process ends, so that a refused model changes nothing.
			const model = await restartModel(hub.options, childId, lead);
			await checkSubAgentModel(hub.options, subAgentModelOf(hub.options, lead.subAgentModel), lead.secrets);
			lead.restarting = true;
			try {
				if (hub.options.launch !== undefined) await killMarked(hub.options.machine.ports, [childId]);
			} finally {
				lead.restarting = false;
			}
			lead.model = model;
			lead.token = {};
			refuseSteers(lead);
			lead.meter.gone();
			lead.process?.closeStdin();
			lead.process?.close();
			lead.process = undefined;
			await launch(hub, childId, lead);
		},
		async adopt({ childId, sessionFile, secrets, noRestart, model, subAgentModel }) {
			if (!hub.leads.has(childId)) hub.leads.set(childId, newLead({ sessionFile, workDir: jobFolders(options, childId).workDir, secrets: [...secrets], noRestart, model, subAgentModel }));
		},
		close: () => closeRoute(hub),
		running: (childId) => hub.leads.get(childId)?.process !== undefined,
		turnRunning: (childId) => hub.leads.get(childId)?.turnRunning === true,
		workFolder: (childId) => hub.leads.get(childId)?.workDir,
		activity: (childId) => hub.leads.get(childId)?.meter.activity(),
		stats(childId) {
			const lead = hub.leads.get(childId);
			return lead === undefined || hub.closing ? Promise.resolve(null) : lead.meter.ask(lead.process, hub.options.codingHarness.statsLine());
		},
	};
}
