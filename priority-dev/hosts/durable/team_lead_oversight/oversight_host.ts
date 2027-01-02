import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Models } from "@earendil-works/pi-ai/models";
import { type Conversation, type ConversationId, type ConversationInit, createRegistry, defineExtension, Harness, type Storage } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createBoard } from "@howaboua/pi-durable-board";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { type AttentionItem, openSecretPushBlockedItem } from "../attention_notification/attention_item.ts";
import { attentionLevel } from "../attention_notification/attention_level.ts";
import type { Notifier } from "../attention_notification/attention_notifier.ts";
import { type ExitTimer, processExits } from "../attention_notification/process_exit.ts";
import { startEscalationWatch } from "../attention_notification/escalation_watch.ts";
import { silentStopWatch, type SilentWatchDeps } from "../attention_notification/silent_watch.ts";
import { askedIn, openAsk } from "../attention_notification/open_ask.ts";
import type { BoardSteer } from "../board_wake/lead_steers/send_lead_steer.ts";
import { boardWake, type WakeOptions } from "../board_wake/board_wake.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { keepEarlierCuts } from "../conversation_view/earlier_entries.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import type { CheckReport } from "../done_check/done_check.ts";
import { type Goal, goalOfTurn } from "../done_check/goal_input.ts";
import { checkReport } from "../done_check/stop_check.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { abortableModels, modelRef, realModels } from "../conversation_host/orchestrator_model.ts";
import { settleEarlierPresses } from "../orchestrator_board/press_held_post.ts";
import { heldPostPressTask, type HeldPostPressTask } from "../orchestrator_board/press_task.ts";
import { readOnlyBoard } from "../orchestrator_board/read_only_board.ts";
import type { PolicySource } from "../policy_source/policy_source.ts";
import { withSeatModel } from "../team_lead_board/bridge_model.ts";
import { endInterruptedCalls } from "../team_lead_board/seat_calls/interrupted_calls.ts";
import { reportInterruptedCalls } from "../team_lead_board/seat_calls/report_interrupted_calls.ts";
import { leadAddresses } from "../team_lead_board/seat.ts";
import { teamLeadBoard } from "../team_lead_board/team_lead_board.ts";
import { leadThreads } from "../lead_threads/lead_threads.ts";
import { steerGate, type GateDecision } from "../steer_gate/steer_gate.ts";
import type { SteerDeps } from "../steer_delivery/steer_team_lead_tool.ts";
import { AUTHORIZATION_RECORD_KIND, type AuthorizationRecord } from "../steer_delivery/authorization_record.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";
import { recordLeadMaxCost } from "../cost_target/goal_spend.ts";
import { guardGoalExecution } from "../cost_target/stop_at_target.ts";
import type { ChildReading } from "../stop_delivery/child_reading.ts";
import { deliverStops } from "../stop_delivery/deliver_stop.ts";
import { confirmedJobStarter } from "../team_file/start_confirmed_job.ts";
import { type ConfirmedJob, type TeamCards, teamCards } from "../team_file/team_card.ts";
import { type HostDigestOptions, hostDigests } from "../stop_delivery/digest_runner.ts";
import { figuresAtStop } from "../stop_delivery/stop_figures.ts";
import type { LeadActivity, LeadStats, StartedProcess, TeamLeadRecord, TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { catchUpTeamLeads } from "../team_lead_registry/missed_work.ts";
import { checkLeadName, freeLeadName } from "../team_lead_registry/lead_names.ts";
import { openOrchestrators, orchestratorRecord, ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import { admitPendingCardStarts } from "../orchestrator_start/confirm_start.ts";
import { proposeOrchestratorTool } from "../orchestrator_start/propose_tool.ts";
import { teamLeadRestarter } from "../team_lead_registry/restart_team_lead_tool.ts";
import { providerRecovery, type RecoveryTimer } from "../provider_recovery/provider_recovery.ts";
import { adoptTeamLeads, allTeamLeadRecords, grantResetText, leadModel, leadModels, noRestartOf, saveLeadModel, saveTeamLeadRecord, teamLeadRecord } from "../team_lead_registry/team_lead_records.ts";
import { NoRestartError } from "../stop_delivery/team_lead_route.ts";
import { DEFAULT_MODELS } from "../model_settings/host_models.ts";
import { redactModels, type Redactor } from "../secret_sharing/secret_redaction.ts";
import { overtakingRoute } from "../attention_notification/later_facts.ts";
import type { AccessMode, WorkspaceMode } from "../goal_delivery/launch_spec.ts";
import { activeGoalId, goalHasRepoGrant, recordGoalRepoGrant } from "../goal_delivery/goal_repo_grant.ts";
import { holdStart, settleHeldStarts, telegramInputOf } from "../goal_delivery/held_start.ts";
import { type RepoStart, repoStart } from "../goal_delivery/repo_start.ts";
import type { StartedByTool, StartTeamLeadAsked, StartTurn } from "../goal_delivery/start_team_lead_tool.ts";
import { takeDownTeamLead } from "../goal_delivery/take_down_tool.ts";
import { type EngineerGrant, engineerGrant } from "../secret_sharing/engineer_grant.ts";
import { readConfig } from "../host_config/config_file.ts";
import type { ModelCheck } from "../host_config/model_check.ts";
import { assertRepoListed } from "../host_config/repo_list.ts";
import { behindNoticesForLead, pushLeadWork, saveLeadWip } from "../repo_workspace/git_sync.ts";
import { repoFromLink, repoKey, repoOf } from "../repo_workspace/repo_goal.ts";
import { checkVaultHolds, learnSecrets, learnWholeVault, secretNames } from "../secret_sharing/secret_vault.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { askEngineer } from "../waiting_lead/held_steer.ts";
import { reportCutOffReadings, type ReadState, waitingState } from "../waiting_lead/waiting_state.ts";
import { oversightTools } from "./oversight_tools.ts";
import { refusedCallGuard } from "./refused_call_guard.ts";
import { teamLeadMemory } from "./team_lead_memory.ts";

/** The authored prompt of the orchestrator, with the reply rules at their mark in its process part. */
export const ORCHESTRATOR_INSTRUCTIONS = readFileSync(new URL("../../../agents/orchestrator.md", import.meta.url), "utf8")
	.trim()
	// A function, so that a `$` in the rules stays as written.
	.replace("<!-- reply rules -->", () => readFileSync(new URL("../orchestrator_judgement/orchestrator_instructions.md", import.meta.url), "utf8").trim());

const CHIEF_PART = readFileSync(new URL("../../../agents/chief_part.md", import.meta.url), "utf8").trim();
const CO_ORCHESTRATOR_PART = readFileSync(new URL("../../../agents/co_orchestrator_part.md", import.meta.url), "utf8").trim();
export const CHIEF_INSTRUCTIONS = `${ORCHESTRATOR_INSTRUCTIONS}\n\n${CHIEF_PART}`;
export const CO_ORCHESTRATOR_INSTRUCTIONS = `${ORCHESTRATOR_INSTRUCTIONS}\n\n${CO_ORCHESTRATOR_PART}`;

/** Something that happened in the host that a probe can log. The host emits each one once, in the order that it happened. */
export type OversightEvent =
	| { kind: "stop_read"; reading: ChildReading }
	| { kind: "reading_admitted"; requestId: string }
	| { kind: "steer_decided"; childId: string; decision: GateDecision }
	| { kind: "steer_sent"; childId: string; actionHash: string }
	| { kind: "attention_opened"; item: AttentionItem };

export type OversightHostOptions = {
	storeFile: string;
	model: string;
	/** A test seam: omitted, the host builds the real models of the provider of `model`. */
	models?: Models;
	route: TeamLeadRoute;
	/** Runs `priority read`, `priority advance`, `cat`, and `wc` on the machine of the team leads. */
	ports: ProcessPort;
	/** The jobs folder on the machine of the team leads. The rolling digests sit under it. Omitted: no rolling digest. */
	jobsRoot?: string;
	/** The timer of the rolling digest. */
	every?: HostDigestOptions["every"];
	/** The coding harness that reads the session files and starts the inspector. Omitted: Pi. */
	codingHarness?: CodingHarnessAdapter;
	notifier: Notifier;
	/** The gate that decides each steer. Omitted: `steerGate`, which calls evaluate with `policy.current()`. */
	gate?: SteerDeps["gate"];
	/** What the steer tool needs to ask the decider of a DECIDE rule: `fetch` and the environment that holds the key. Omitted: such a steer stays ASK with no call. */
	decider?: SteerDeps["decider"];
	/** The policy file that the steer gate reads at each decision. Omitted: PRIORITY_POLICY. */
	policy?: PolicySource;
	/** The instructions of the orchestrator. Omitted: `ORCHESTRATOR_INSTRUCTIONS`. A spike that reads the steps another way says so here. */
	instructions?: string;
	/** The model of the read-only inspector session of `inspect_workspace`. Omitted: DEFAULT_MODELS.inspector. */
	inspectorModel?: string;
	/**
	 * The vault on the machine of the team leads, and the redactor. When the host starts, the redactor learns every vault file, and every value of the .env at `launch.envFile`.
	 * It also learns the value of each secret that a started team lead names. With `launch`, the inspector starts through the narrowed launch. Omitted: no redaction.
	 */
	secrets?: { vaultDir: string; redactor: Redactor; launch?: LaunchOptions };
	/** The config file of the host (ADR-0060). The host reads it at each start of a team lead, for its models and its `repo_access`. Omitted: no config. */
	configFile?: string;
	now?(): number;
	/** The timers of the orchestrator's wake for board posts. */
	wake?: WakeOptions;
	/** The timer of the wait after the exit of a team lead. */
	exitTimer?: ExitTimer;
	/** The timer of the wait before a new try after a failure of the model provider. */
	recoveryTimer?: RecoveryTimer;
	/** The timer of the look for silent stops. */
	silentEvery?: SilentWatchDeps["every"];
	/** The longest wait for the answer to a board call of a team lead, from the time that the call runs. Omitted: 90 seconds. */
	boardBudgetMs?: number;
	/** Optional model list validator run on every model in `start_team_lead` `models` before starting a lead. */
	modelCheck?: ModelCheck;
	/** Optional directory of shape YAML files offered through `list_shapes` and `start_shape`. */
	shapesDir?: string;
	observe?(event: OversightEvent): void;
};

/** A team lead that the host started: its task, its start time, the time of its newest stop, its newest Reading, how the reading of that stop stands, and whether a turn of it runs now. Times are ms since the epoch. */
export type StartedTeamLead = { childId: string; task: string; startedAt: number; orchestratorId?: string; lastStopAt?: number; newest?: ChildReading; reading?: ReadState; turnRunning?: true; activity?: LeadActivity; figures?: LeadStats; check?: CheckReport };

export type OversightHost = {
	harness: Harness;
	/** The store of `harness`. The board view of the web page reads the saved threads from it. */
	storage: Storage;
	orchestratorId: string;
	/**
	 * Start a team lead through the route. The host knows the team lead from then on: the steer gate lists it as a known team lead.
	 * It starts with the secrets that `secret:NAME` names in the task, and in `inputNames`.
	 */
	startTeamLead(task: string, inputNames?: string[]): Promise<{ childId: string; sessionFile: string }>;
	/** Start a team lead with exactly these secret names besides those of the task: the start that the engineer allowed. */
	startAllowed(task: string, secrets: string[], asked: { name?: string; note?: string; goal?: string | undefined; goalId?: string | undefined; check?: string | undefined; role?: string; models?: string[]; workspace?: WorkspaceMode; sharedWith?: string; access?: AccessMode; baseCommit?: string; orchestratorId?: string }): Promise<{ childId: string }>;
	/** The cards of team files: what the job of a file gets, and the one confirm of each card. */
	teamCards: TeamCards;
	/** Start the job that the engineer confirmed on a card. It checks the repo list and reads the secrets first. */
	startConfirmedJob(job: ConfirmedJob): Promise<{ childId: string; sessionFile: string }>;
	/** The name of a team lead on the board. */
	leadName(childId: string): string | undefined;
	/** The team leads that this host started, in start order. */
	teamLeads(): StartedTeamLead[];
	/** What a steer of the engineer's press needs besides the harness and the id of the steer. */
	steering: Pick<SteerDeps, "state" | "route" | "ports" | "now" | "session" | "transcriptRef" | "post" | "start">;
	/** Start a team lead again when its process does not run. It shares one restart with `restart_team_lead`. */
	restartIfStopped(childId: string): Promise<"running" | "started">;
	/** The number of each question item that the orchestrator answers from entry `from` to entry `to` asked. */
	askedIn(from: number, to: number): Promise<number[]>;
	/** Stop the timer of the rolling digest. */
	stopDigests(): void;
	/** The task that posts a held board post that the engineer allowed. */
	boardPress: HeldPostPressTask;
	/** Each secret value that the host holds becomes its marker. The web page and Telegram apply it to each text that they show or send. */
	redact(text: string): string;
	/** Runtime controls for goal budget enforcement (`cost_target/stop_at_target.ts`). */
	budgetControl?: {
		notifier: Notifier;
		stopLead(childId: string): Promise<void>;
		cancelRecovery(childId: string): void;
		clearRecovery(childId: string): Promise<void>;
	};
	/** Runtime controls for clean team lead take-down (`goal_delivery/take_down_tool.ts`). */
	takeDownControl?: {
		workFolder(childId: string): string | undefined;
		stopLead(childId: string): Promise<void>;
		cancelRecovery(childId: string): void;
		suppressExit(childId: string): void;
		saveWip?(record: Readonly<TeamLeadRecord>): Promise<boolean> | boolean;
		pushWork?(childId: string, workFolder?: string): Promise<unknown>;
	};
	/** Create a co-orchestrator conversation with read-only board and co-orchestrator role instructions. */
	coOrchestrator?: {
		create(o: { model: string; init: ConversationInit }): Promise<string>;
	};
};

async function abortConversationWork(harness: Harness, conv: Awaited<ReturnType<Harness["root"]>>): Promise<void> {
	const { tasks, submissions } = await harness.inspect(BACKGROUND_CONTEXT);
	for (const { record } of tasks) {
		if (record.conversationId === conv.id) await harness.abortTask(record.id, BACKGROUND_CONTEXT);
	}
	for (const sub of submissions) {
		if (sub.conversationId === conv.id && sub.status === "queued") await harness.abortSubmission(sub.id, BACKGROUND_CONTEXT, conv.id);
	}
	await conv.abort(BACKGROUND_CONTEXT);
}

/**
 * Open the host of route R2a: one Durable harness on a SQLite store, with one orchestrator that has the tools `steer_team_lead` and `session_transcript`, a `board` tool that only reads, and `board_post`.
 * A stop of a team lead (the route calls the handler that the host gave to `route.onStop`) admits one quoted input with the last response to the
 * orchestrator. The Reading follows, and becomes the newest of its team lead.
 */
export async function startOversightHost(options: OversightHostOptions): Promise<OversightHost> {
	const { route, ports } = options;
	const codingHarness = options.codingHarness ?? piHarness;
	const now = options.now ?? Date.now;
	const observe = options.observe ?? (() => {});
	const memory = teamLeadMemory();
	const model = modelRef(options.model);
	let harness: Harness | undefined;
	let hostRef: OversightHost | undefined;
	const currentHarness = () => {
		if (harness === undefined) throw new Error("The host has no harness yet");
		return harness;
	};
	const currentHost = () => {
		if (hostRef === undefined) throw new Error("The host has not opened yet");
		return hostRef;
	};
	const redact = (value: string) => options.secrets?.redactor.redact(value) ?? value;
	let leadBoard: ReturnType<typeof teamLeadBoard> | undefined;
	const remember = ({ childId, sessionFile, task, startedAt, orchestratorId, goal, goalId, check, checkResult, workspace, access, name = freeLeadName(undefined, childId, memory.names.values()) }: TeamLeadRecord) => {
		memory.refs.set(childId, { route: "R2a", sessionFile });
		memory.started.set(childId, { childId, task, startedAt, ...(orchestratorId === undefined ? {} : { orchestratorId }) });
		memory.names.set(childId, name);
		if (goal !== undefined) memory.goals.set(childId, goal);
		if (goalId !== undefined) memory.goalIds.set(childId, goalId);
		if (check !== undefined) memory.checks.set(childId, { command: check, ...(checkResult === undefined ? {} : { result: checkResult }) });
		if (workspace !== undefined) memory.workspaces.set(childId, workspace);
		if (access !== undefined) memory.accesses.set(childId, access);
	};
	const fileConfig = () => (options.configFile === undefined ? undefined : readConfig(options.configFile));
	const isListedRepo = (read: ReturnType<typeof fileConfig>, key: string) => {
		if (read === undefined) return true;
		const [owner = "", name = ""] = key.split("/");
		try {
			assertRepoListed(read, { owner, name });
			return true;
		} catch {
			return false;
		}
	};
	const recordGoalRepos = async (goalId: string | undefined, grant: EngineerGrant, read: ReturnType<typeof fileConfig>, orchestratorId?: string) => {
		if (goalId === undefined || !grant.typed || grant.repos.size === 0) return;
		const approved = [...grant.repos].filter((key) => isListedRepo(read, key));
		if (approved.length === 0) return;
		await currentHarness().commit(async (tx) => {
			for (const key of approved) await recordGoalRepoGrant(tx, goalId, key, orchestratorId);
		}, BACKGROUND_CONTEXT);
	};
	// Before a secret is read, and before a grant item opens.
	const assertTaskListed = (task: string, read: ReturnType<typeof fileConfig>) => {
		const repo = repoOf(task);
		if (read !== undefined && repo !== undefined) assertRepoListed(read, repo);
	};
	const GITHUB_TOKEN_NAMES = new Set(["GITHUB_PERSONAL_ACCESS_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"]);
	const resolveSharedWorkFolder = async (workspace: WorkspaceMode | undefined, sharedWith: string | undefined, orchestratorId?: string): Promise<string | undefined> => {
		const shared = workspace === "shared-one-writer" || workspace === "shared-multi-writer";
		if (!shared && sharedWith === undefined) return undefined;
		if (sharedWith === undefined || sharedWith.trim() === "") throw new Error(`sharedWith is required when workspace is ${workspace ?? "shared"}`);
		const byId = memory.started.has(sharedWith) ? sharedWith : undefined;
		const byName = [...memory.names].find(([, name]) => name === sharedWith)?.[0];
		let targetId = byId ?? byName;
		let targetRecord: Readonly<TeamLeadRecord> | undefined;
		if (targetId === undefined) {
			const records = await allTeamLeadRecords(currentHarness());
			targetRecord = records.find((record) => record.childId === sharedWith || record.name === sharedWith);
			targetId = targetRecord?.childId;
		}
		if (targetId === undefined) throw new Error(`Unknown sharedWith target: ${sharedWith}`);
		if (orchestratorId !== undefined && leadOwner(targetId) !== orchestratorId) throw new Error(`Unknown sharedWith target: ${sharedWith}`);
		const direct = route.workFolder?.(targetId);
		const folder = direct ?? (targetRecord ?? (await teamLeadRecord(currentHarness(), targetId)))?.workFolder;
		if (folder === undefined || folder === "") throw new Error(`Team lead ${sharedWith} has no workFolder`);
		return folder;
	};
	const startNamed = async (task: string, inputNames: string[] = [], { name: requested, note, goal, goalId, check, model: chosen, role, models, workspace, sharedWith, access, baseCommit: askedBaseCommit, orchestratorId, read = fileConfig() }: { name?: string; note?: string; goal?: string | undefined; goalId?: string | undefined; check?: string | undefined; model?: string; role?: string; models?: string[]; workspace?: WorkspaceMode; sharedWith?: string; access?: AccessMode; baseCommit?: string; orchestratorId?: string; read?: ReturnType<typeof readConfig> } = {}) => {
		const { teamLead: configured, subAgent } = read?.config.models ?? {};
		const coTeamLead = orchestratorId !== undefined && orchestratorId !== String(rootId) ? (await orchestratorRecord(currentHarness(), orchestratorId))?.teamLeadModel : undefined;
		const teamLead = chosen ?? models?.[0] ?? coTeamLead ?? configured;
		checkLeadName(requested);
		assertTaskListed(task, read);
		const sharedWorkFolder = await resolveSharedWorkFolder(workspace, sharedWith, orchestratorId);
		const isReadOnly = access === "read" || workspace === "shared-one-writer";
		const rawNames = [...new Set([...secretNames(task), ...inputNames])];
		const names = isReadOnly ? rawNames.filter((name) => !GITHUB_TOKEN_NAMES.has(name)) : rawNames;
		if (options.secrets !== undefined) await learnSecrets(ports, options.secrets, names);
		const orchNames = (await openOrchestrators(currentHarness(), String(rootId))).map((o) => o.name);
		let saved = false;
		const save = async ({ childId, sessionFile, secrets = names, model, subAgentModel, baseCommit, workFolder }: StartedProcess) => {
			// No await between the choice of the name and `remember`, so concurrent starts get different names.
			const resolvedModel = model ?? teamLead;
			const resolvedBaseCommit = baseCommit ?? askedBaseCommit;
			const resolvedWorkFolder = workFolder ?? route.workFolder?.(childId) ?? sharedWorkFolder;
			const record: TeamLeadRecord = {
				childId, task, sessionFile, secrets, grantRule: 1 as const, startedAt: now(), name: freeLeadName(requested, childId, [...memory.names.values(), ...orchNames]),
				...(orchestratorId === undefined ? {} : { orchestratorId }),
				...(resolvedModel === undefined ? {} : { model: resolvedModel }),
				...(subAgentModel === undefined ? {} : { subAgentModel }),
				...(goal === undefined ? {} : { goal }),
				...(goalId === undefined ? {} : { goalId }),
				...(check === undefined ? {} : { check }),
				...(resolvedBaseCommit === undefined ? {} : { baseCommit: resolvedBaseCommit }),
				...(resolvedWorkFolder === undefined ? {} : { workFolder: resolvedWorkFolder }),
				...(role === undefined ? {} : { role }),
				...(models === undefined ? {} : { models }),
				...(workspace === undefined ? {} : { workspace }),
				...(sharedWith === undefined ? {} : { sharedWith }),
				...(access === undefined ? {} : { access }),
			};
			remember(record);
			await saveTeamLeadRecord(currentHarness(), record);
			saved = true;
		};
		const started = await route.start(task, { ...(options.secrets === undefined ? {} : { secrets: names }), ...(note === undefined ? {} : { note }), ...(teamLead === undefined ? {} : { model: teamLead }), ...(subAgent === undefined ? {} : { subAgentModel: subAgent }), ...(check === undefined ? {} : { check }), ...(workspace === undefined ? {} : { workspace }), ...(sharedWith === undefined ? {} : { sharedWith }), ...(access === undefined ? {} : { access }), ...(askedBaseCommit === undefined ? {} : { baseCommit: askedBaseCommit }), ...(sharedWorkFolder === undefined ? {} : { workFolder: sharedWorkFolder }), onStarted: save });
		// A route that does not call `onStarted` gets its record saved here.
		if (!saved) await save(started);
		const { childId, sessionFile } = started;
		await threads.open(childId);
		return { sessionFile, ...(await leadOf(childId)) };
	};
	const leadOf = async (childId: string) => {
		const address = [...(await leadAddresses(currentHarness()))].find(([, id]) => id === childId)![0];
		return { childId, name: memory.names.get(childId)!, address };
	};
	// A start that lacks a grant waits for a press. It throws with what the result says, and gives the team lead when a press started it already.
	const hold = async (plan: RepoStart & Required<Pick<RepoStart, "lacks">> & { job: Goal | undefined }, grant: EngineerGrant, turn: StartTurn, asked: StartTeamLeadAsked = {}, goalId?: string): Promise<StartedByTool> => {
		const name = asked.name ?? "";
		checkLeadName(name || undefined);
		// The vault must hold each name before the engineer is asked.
		if (options.secrets !== undefined) await checkVaultHolds(ports, options.secrets.vaultDir, plan.secrets);
		const start = {
			task: plan.task, name, secrets: plan.secrets, repo: plan.lacks.repo,
			orchestratorId: String(turn.conversationId),
			...(plan.note === undefined ? {} : { note: plan.note }), ...plan.job, ...(goalId === undefined ? {} : { goalId }), callKey: turn.key,
			...(asked.role === undefined ? {} : { role: asked.role }),
			...(asked.models === undefined ? {} : { models: asked.models }),
			...(asked.workspace === undefined ? {} : { workspace: asked.workspace }),
			...(asked.sharedWith === undefined ? {} : { sharedWith: asked.sharedWith }),
			...(asked.access === undefined ? {} : { access: asked.access }),
			...(asked.baseCommit === undefined ? {} : { baseCommit: asked.baseCommit }),
		};
		const from = await telegramInputOf(currentHarness(), turn.conversationId, turn.context);
		const { held, opened } = await holdStart(currentHarness(), { start, named: grant.named, from, now });
		if (opened !== null) await notifier.send(opened);
		if (held.childId !== undefined) return leadOf(held.childId);
		const waits = held.state === "denied" ? `The engineer denied attention item #${held.number}, so do not try it again.` : `The start waits for a press of the engineer on attention item #${held.number}. Do not call start_team_lead again for it.`;
		throw new Error(`${plan.lacks.why} ${waits}`);
	};
	const startTeamLead = async (task: string, inputNames?: string[]) => {
		const { childId, sessionFile } = await startNamed(task, inputNames);
		return { childId, sessionFile };
	};
	const plainBoard = createBoard({ summary: false });
	const waiting = waitingState({
		harness: currentHarness,
		route: {
			async steer(childId, text) {
				const notices = await behindNoticesForLead(route.workFolder?.(childId), childId).catch(() => []);
				const steeredText = notices.length > 0 ? `${text}\n${notices.join("\n")}` : text;
				const answer = await route.steer(childId, steeredText);
				if (answer === "queued") await exits.withdraw(childId);
				return answer;
			},
		},
		now,
		redact,
	});
	const restartIfStopped = teamLeadRestarter({
		running: (childId) => route.running?.(childId) === true,
		restart: async (childId) => {
			const blocked = await noRestartOf(currentHarness(), childId);
			if (blocked !== undefined) throw new NoRestartError(blocked);
			if (!(await guardGoalExecution(currentHost(), { childId }))) throw new Error(`Team lead ${childId} stopped at cost target.`);
			await exits.restart(childId, () => route.restart(childId));
		},
	});
	const steers = overtakingRoute({ harness: currentHarness, storage: () => storage, now }, waiting);
	const notifier: Notifier = {
		send: async (item) => {
			observe({ kind: "attention_opened", item });
			await options.notifier.send(item);
		},
	};
	let rootId: ConversationId | undefined;
	const leadOwner = (childId: string) => {
		const lead = memory.started.get(childId);
		return rootId === undefined ? lead?.orchestratorId : ownerOf(lead ?? {}, String(rootId));
	};
	const ask = (decision: GateDecision, steer: BoardSteer) => {
		const orchestratorId = steer.orchestratorId ?? leadOwner(steer.childId);
		return askEngineer({ harness: currentHarness(), state: memory.state, notifier, now, ...(orchestratorId === undefined ? {} : { orchestratorId }) }, decision, steer);
	};
	const running = (childId: string) => route.running?.(childId) !== false;
	const leadName = (childId: string) => memory.names.get(childId);
	const exits = processExits({
		store: () => ({ harness: currentHarness(), storage }),
		state: memory.state,
		now,
		notifier,
		done: (childId) => memory.newest.get(childId)?.reading.result?.status === "done",
		running: (childId) => route.running?.(childId) === true,
		name: (childId) => leadName(childId) ?? childId,
		owner: leadOwner,
		setTimer: options.exitTimer,
	});
	const silent = silentStopWatch({ store: () => ({ harness: currentHarness(), storage }), route, memory, state: memory.state, now, notifier, owner: leadOwner, every: options.silentEvery });
	const wake = boardWake({
		...options.wake,
		now,
		redact,
		route: { steer: waiting.steer, turnRunning: (childId) => route.turnRunning?.(childId) === true },
		running,
		leadName,
		leadOwner,
		ask,
		state: memory.state,
		policy: () => options.policy?.current(),
		allowRoot: (orchestratorId?: string) => guardGoalExecution(currentHost(), { orchestratorId: orchestratorId ?? "root" }),
		allowLead: (childId) => guardGoalExecution(currentHost(), { childId }),
	});
	// Each post goes through this one `board` tool, so no post misses the outbox.
	const board = { ...plainBoard, tool: wake.tool(plainBoard.tool) };
	const threads = leadThreads({ board: plainBoard, name: (childId) => memory.names.get(childId), owner: leadOwner, redact });
	const tools = oversightTools({
		board,
		...(options.policy === undefined ? {} : { policy: options.policy }),
		// The model may leave `secret:NAME` out of its task, so the start adds the names of the message that started the turn. A secret or a repo that
		// this message does not name starts nothing: a board post or a stop could have put it there.
		start: async (task, turn, asked = {}) => {
			if (asked.models !== undefined && options.modelCheck !== undefined) {
				for (const candidate of asked.models) {
					const cause = await options.modelCheck("teamLead", candidate);
					if (cause !== null) throw new Error(cause);
				}
			}
			const ownerId = String(turn.conversationId);
			const read = fileConfig();
			const repoAccess = read?.config.repoAccess ?? new Map<string, string[]>();
			const grant = await engineerGrant(currentHarness(), turn.conversationId, turn.context, repoAccess);
			const leads = [...memory.started.keys()]
				.filter((childId) => leadOwner(childId) === ownerId)
				.map((childId) => ({ childId, goal: memory.goals.get(childId), goalId: memory.goalIds.get(childId), check: memory.checks.get(childId)?.command }));
			const job = await goalOfTurn(currentHarness(), turn.conversationId, turn.context, leads);
			const goalId = await activeGoalId(currentHarness(), turn.conversationId, turn.context, leads);
			const taskRepo = repoOf(task);
			const paramRepo = asked.repo !== undefined ? repoFromLink(asked.repo) : undefined;
			if (read !== undefined) {
				if (taskRepo !== undefined) assertRepoListed(read, taskRepo);
				if (paramRepo !== undefined) assertRepoListed(read, paramRepo);
			}
			const askedRepo = paramRepo ?? taskRepo;
			const goalRepos = goalId !== undefined && askedRepo !== undefined && (await goalHasRepoGrant(currentHarness(), goalId, repoKey(askedRepo), ownerId)) ? new Set([repoKey(askedRepo)]) : undefined;
			const plan = repoStart({ task, repo: asked.repo, grant, goalRepos, repoAccess, vault: options.secrets !== undefined, access: asked.access });
			await resolveSharedWorkFolder(asked.workspace, asked.sharedWith, ownerId);
			if (plan.lacks !== undefined) {
				assertTaskListed(plan.task, read);
				if (plan.lacks.repo === null) await recordGoalRepos(goalId, grant, read, ownerId);
				return hold({ ...plan, job, lacks: plan.lacks }, grant, turn, asked, goalId);
			}
			const lead = await startNamed(plan.task, plan.secrets, { ...asked, note: plan.note, ...job, goalId, orchestratorId: ownerId, read });
			await recordGoalRepos(goalId, grant, read, ownerId);
			return { ...lead, ...(plan.access === undefined ? {} : { access: plan.access }) };
		},
		lead: leadOf,
		leadOwner,
		memory,
		ports,
		restart: restartIfStopped,
		takeDown: (childId, callerId) => takeDownTeamLead(currentHost(), childId, callerId === undefined ? {} : { orchestratorId: callerId }),
		allowStart: (orchestratorId) => guardGoalExecution(currentHost(), { orchestratorId: orchestratorId ?? "root" }, { abortTurn: false }),
		allow: (childId) => guardGoalExecution(currentHost(), { childId }, { abortTurn: false }),
		allowRestart: (childId) => guardGoalExecution(currentHost(), { childId }, { abortTurn: false }),
		steering: steers,
		route,
		post: threads.postSteer,
		notifier,
		gate: options.gate ?? ((call, state) => steerGate(call, state, options.policy?.current())),
		decider: options.decider,
		now,
		observe,
		redact,
		inspectorModel: options.inspectorModel ?? DEFAULT_MODELS.inspector,
		...(options.secrets?.launch === undefined ? {} : { launch: options.secrets.launch }),
		...(options.shapesDir === undefined ? {} : { shapesDir: options.shapesDir }),
		...(options.modelCheck === undefined ? {} : { modelCheck: options.modelCheck }),
		harness: currentHarness,
		codingHarness,
	});
	if (options.secrets !== undefined) await learnWholeVault(ports, { vaultDir: options.secrets.vaultDir, envFile: options.secrets.launch?.envFile, redactor: options.secrets.redactor });
	const registry = createRegistry();
	registry.install(tools);
	const orchestratorIds = new Set<ConversationId>();
	const boardExtension = readOnlyBoard(board, (id) => orchestratorIds.has(id));
	registry.install(boardExtension);
	registry.install(refusedCallGuard);
	const proposeTool = proposeOrchestratorTool({
		harness: currentHarness,
		chiefId: () => String(rootId),
		takenLeadNames: () => memory.names.values(),
		readConfig: fileConfig,
		defaultOrchestratorModel: options.model,
		...(options.modelCheck === undefined ? {} : { checkModel: options.modelCheck }),
		now,
	});
	const chiefTools = defineExtension({ name: "chief-orchestrator", tools: [proposeTool] });
	registry.install(chiefTools);
	const boardPress = heldPostPressTask(board.tool);
	registry.install(defineExtension({ name: "held-post-press", tasks: [boardPress] }));
	const storage = await openNodeSqliteStorage(options.storeFile);
	const rawModels = options.secrets === undefined ? (options.models ?? realModels([model])) : redactModels(options.models ?? realModels([model]), redact);
	harness = await Harness.open(storage, { models: abortableModels(withSeatModel(rawModels)), registry }, BACKGROUND_CONTEXT);
	board.bind(harness, storage);
	await waiting.start(memory);
	const coExtensions = [tools, boardExtension, refusedCallGuard];
	const agent = { model, extensions: [...coExtensions, chiefTools], instructions: options.instructions ?? CHIEF_INSTRUCTIONS };
	const root = await harness.root(BACKGROUND_CONTEXT, { agent });
	// `root` sets the agent only when it makes the conversation, so a root of an older store gets the model, the selection, and the instructions here.
	await root.configure(agent, BACKGROUND_CONTEXT);
	rootId = root.id;
	orchestratorIds.add(root.id);
	for (const { id } of await openOrchestrators(harness, String(root.id))) {
		orchestratorIds.add(Number(id) as ConversationId);
	}
	leadBoard = teamLeadBoard({ harness, storage, board, extension: boardExtension, orchestratorId: root.id, leadOwner, redact, budgetMs: options.boardBudgetMs, leads: () => [...memory.names].map(([childId, name]) => ({ childId, name })), running: (childId) => route.running?.(childId) === true });
	threads.bind({ harness, orchestratorId: root.id, seats: leadBoard });
	const [opened, orchestratorId] = [harness, String(root.id)];
	await endInterruptedCalls(harness);
	// Before scheduling starts: a turn that runs again must know each stored team lead.
	const adopted: TeamLeadRecord[] = [];
	const take = (record: TeamLeadRecord) => {
		adopted.push(record);
		remember(record);
	};
	await adoptTeamLeads(harness, route, take, (reset) => admitHostInput(currentHarness(), leadOwner(reset.childId) ?? String(root.id), grantResetText(reset), `grant-reset:${reset.childId}`));
	const convCache = new Map<string, Conversation>([[String(root.id), root]]);
	const escalations = await startEscalationWatch({
		harness,
		conversation: root,
		conversations: async () => {
			const list = await openOrchestrators(opened, String(root.id));
			for (const each of list) {
				if (convCache.has(each.id)) continue;
				const conv = await opened.conversation(Number(each.id) as ConversationId, BACKGROUND_CONTEXT);
				if (conv !== undefined) convCache.set(each.id, conv);
			}
			return list.map((each) => convCache.get(each.id)).filter((c): c is Conversation => c !== undefined);
		},
		state: memory.state,
		now,
		notifier,
		leadOwner,
	});
	for (const [owner, childIds] of Map.groupBy([...memory.names.keys()], (id) => leadOwner(id) ?? String(root.id))) {
		await keepEarlierCuts(harness, Number(owner) as ConversationId, childIds);
	}
	// Before the catch-up: it starts readings of this run, and none of those was cut off.
	await reportCutOffReadings(harness, String(root.id), now, leadOwner);
	const digests = hostDigests({ ports, route, jobsRoot: options.jobsRoot, every: options.every, refs: memory.refs, redact });
	const recovery = providerRecovery({
		harness: currentHarness,
		now,
		modelOf: (childId) => leadModel(opened, childId),
		models: async (childId) => {
			const { models, teamLeadFallbacks = [] } = fileConfig()?.config ?? { models: {} };
			const perLead = childId === undefined ? undefined : await leadModels(opened, childId);
			if (perLead !== undefined && perLead.length > 0) return [...new Set([...perLead, ...teamLeadFallbacks])];
			const owner = childId === undefined ? undefined : leadOwner(childId);
			const coLead = owner !== undefined && owner !== String(root.id) ? (await orchestratorRecord(opened, owner))?.teamLeadModel : undefined;
			const base = coLead ?? models.teamLead;
			return [...new Set([...(base === undefined ? [] : [base]), ...teamLeadFallbacks])];
		},
		turnRunning: (childId) => route.turnRunning?.(childId) === true,
		restart: restartIfStopped,
		switchModel: async (childId, model) => {
			await exits.restart(childId, () => route.restart(childId, model));
			await saveLeadModel(opened, childId, model);
		},
		steer: waiting.steer,
		ask: async (childId, source, text) => {
			const reason = "The host tried again and tried each fallback model of Settings. The team lead waits.";
			const orchestratorId = leadOwner(childId);
			await openAsk({ kind: "question", childId, ...(orchestratorId === undefined ? {} : { orchestratorId }), source, text: redact(`Team lead ${leadName(childId) ?? childId} cannot go on. ${text}`), reason }, { harness: opened, state: memory.state, now, notifier });
		},
		redact,
		allowed: (childId) => guardGoalExecution(currentHost(), { childId }),
		setTimer: options.recoveryTimer,
	});
	harness.subscribeClose(recovery.close);
	const canPushLead = (childId: string) => (memory.workspaces.get(childId) ?? "own") === "own" && memory.accesses.get(childId) !== "read";
	const pushAndNotify = async (childId: string, workFolder?: string) => {
		if (!canPushLead(childId)) return { state: "nothing" as const };
		const outcome = await pushLeadWork(workFolder ?? route.workFolder?.(childId), childId, options.secrets?.redactor.knownValues?.() ?? []);
		if (outcome.state !== "blocked-secret") return outcome;
		const summary = redact(outcome.findings.map((f) => `${f.file} (${f.kind})`).join(", "));
		const actionHash = createHash("sha256").update(`secret-push-blocked:${childId}:${summary}`).digest("hex");
		const text = redact(`Blocked push of pl/${childId}: potential secret detected in ${summary}.`);
		const reason = redact(`Secret scan matched ${summary}; push to origin was aborted.`);
		const level = attentionLevel(memory.newest.get(childId));
		const orchestratorId = leadOwner(childId);
		const item = await opened.commit((tx) => openSecretPushBlockedItem(tx, { actionHash, childId, ...(orchestratorId === undefined ? {} : { orchestratorId }), text, reason, level, time: now() }), BACKGROUND_CONTEXT);
		if (item !== null) await notifier.send(item);
		return outcome;
	};
	const stops = deliverStops({ harness: opened, orchestratorId, leadOwner, route, ports, session: codingHarness.session, digests, memory, waiting, recovery, post: threads.postStop, now, redact, observe, allow: (childId) => guardGoalExecution(currentHost(), { childId }), saveWip: (childId) => saveLeadWip(route.workFolder?.(childId), childId), pushWork: (childId) => pushAndNotify(childId) });
	const stopRead = figuresAtStop(route, memory.figures, stops.stop, async (childId, cost) => {
		await recordLeadMaxCost(opened, childId, cost);
		await guardGoalExecution(currentHost(), { childId });
	});
	harness.subscribeClose(exits.close);
	harness.subscribeClose(silent.close);
	const withdrawExit = (childId: string) => exits.withdraw(childId).catch((error: unknown) => console.error(`The item of the ended team lead ${childId} did not close:`, error));
	const onStopped = (childId: string, deliver: () => Promise<void>) => withdrawExit(childId).then(() => silent.stopped(childId, deliver)).finally(wake.leadStopped);
	route.onStop((stopped) => onStopped(stopped.childId, () => stopRead(stopped)));
	route.onUnreadStop?.((stop) => onStopped(stop.childId, () => stops.unread(stop)));
	// A process can end with no stop. Its kept steers must still go to the orchestrator.
	route.onExit?.(({ childId }) => {
		exits.exited(childId);
		return wake.leadStopped();
	});
	const host: OversightHost = {
		harness: opened,
		storage,
		orchestratorId,
		startTeamLead,
		startAllowed: startNamed,
		teamCards: teamCards({ ports, codingHarness, launch: options.secrets?.launch, vault: options.secrets !== undefined, repos: route.repos === true, readConfig: fileConfig, redact }),
		startConfirmedJob: confirmedJobStarter({ start: startNamed, admit: (text, requestId) => admitHostInput(opened, orchestratorId, text, requestId) }),
		leadName: (childId: string) => memory.names.get(childId),
		teamLeads: () =>
			[...memory.started.values()].map((lead): StartedTeamLead => ({
				...lead,
				...(memory.newest.has(lead.childId) ? { newest: memory.newest.get(lead.childId) } : {}),
				...(memory.reading.has(lead.childId) ? { reading: memory.reading.get(lead.childId) } : {}),
				...(memory.checks.has(lead.childId) ? { check: checkReport(memory.checks.get(lead.childId)) } : {}),
				...(route.turnRunning?.(lead.childId) === true ? { turnRunning: true } : {}),
				activity: route.activity?.(lead.childId),
				figures: memory.figures.get(lead.childId),
			})),
		steering: { state: memory.state, route: waiting, ports, now, session: codingHarness.session, transcriptRef: (childId: string) => memory.refs.get(childId), post: threads.postSteer, start: restartIfStopped },
		restartIfStopped,
		stopDigests: digests.close,
		boardPress,
		redact,
		askedIn: async (from: number, to: number) => {
			await escalations.scan();
			return askedIn(opened, from, to);
		},
		budgetControl: {
			notifier,
			stopLead: async (childId) => {
				await route.stop?.(childId);
			},
			cancelRecovery: recovery.cancel,
			clearRecovery: recovery.answered,
		},
		takeDownControl: {
			workFolder: (childId) => route.workFolder?.(childId),
			stopLead: async (childId) => {
				await route.stop?.(childId);
			},
			cancelRecovery: recovery.cancel,
			suppressExit: exits.suppress,
			pushWork: (childId, workFolder) => pushAndNotify(childId, workFolder),
		},
		coOrchestrator: {
			async create({ model: coModel, init }) {
				const conv = await opened.createConversation(
					{
						ownership: { kind: "ownerless" },
						agent: { model: modelRef(coModel), extensions: coExtensions, instructions: options.instructions ?? CO_ORCHESTRATOR_INSTRUCTIONS },
						init,
					},
					BACKGROUND_CONTEXT,
				);
				convCache.set(String(conv.id), conv);
				orchestratorIds.add(conv.id);
				return String(conv.id);
			},
		},
	};
	hostRef = host;
	const savedStops = await waiting.savedStops();
	// The status of a lead counts from its newest stop, also from a stop of an earlier host run.
	for (const [childId, { at }] of Object.entries(savedStops)) {
		const lead = memory.started.get(childId);
		if (lead !== undefined && at !== undefined) lead.lastStopAt = at;
	}
	const rootAllowed = await guardGoalExecution(host, { orchestratorId: "root" }, { abortTurn: false });
	if (!rootAllowed) {
		await abortConversationWork(harness, root);
	} else {
		// Before scheduling starts: no steer may start a lead while its session file is looked at.
		await catchUpTeamLeads({
			harness: opened,
			orchestratorId,
			leadOwner,
			ports,
			session: codingHarness.session,
			leads: adopted,
			savedStops,
			records: () => (liveValues(options.storeFile, [AUTHORIZATION_RECORD_KIND]).get(AUTHORIZATION_RECORD_KIND) ?? []) as AuthorizationRecord[],
			// The stop of a job with a check waits for the check, and the host start does not wait for that.
			stop: async (stopped) => {
				const sent = stops.stop(stopped);
				if (!memory.checks.has(stopped.childId)) return sent;
				sent.catch((error: unknown) => console.error(`The missed stop of team lead ${stopped.childId} was not delivered: ${redact(String(error))}`));
			},
			now,
			redact,
		});

		for (const each of await openOrchestrators(harness, String(root.id))) {
			if (each.id === String(root.id)) continue;
			orchestratorIds.add(Number(each.id) as ConversationId);
		}
		harness.resume();
		await admitPendingCardStarts(harness, String(root.id));
		// Before a press can come: a start that this settles must not be one of this run.
		await settleHeldStarts({ harness, storage, orchestratorId: String(root.id) }, now);
		await reportInterruptedCalls(harness, String(root.id), redact, leadOwner);
	}
	await threads.postOwed();
	await wake.start(harness, String(root.id));
	await recovery.start();
	route.onBoard?.(leadBoard);
	// Not awaited: a press task may still run, and the host must not wait for it. A close of the host ends the wait.
	if (rootAllowed) {
		void settleEarlierPresses(host).catch((error: unknown) => console.error("A press of an earlier host run was not settled:", error));
	}
	return host;
}
