import { readFileSync } from "node:fs";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Models } from "@earendil-works/pi-ai/models";
import { type ConversationId, createRegistry, defineExtension, Harness, type Storage } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createBoard } from "@howaboua/pi-durable-board";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { type AttentionItem } from "../attention_notification/attention_item.ts";
import type { Notifier } from "../attention_notification/attention_notifier.ts";
import type { BoardSteer } from "../board_wake/lead_steers/send_lead_steer.ts";
import { boardWake, type WakeOptions } from "../board_wake/board_wake.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { modelRef, realModels } from "../conversation_host/orchestrator_model.ts";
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
import type { ChildReading } from "../stop_delivery/child_reading.ts";
import { deliverStops } from "../stop_delivery/deliver_stop.ts";
import { type HostDigestOptions, hostDigests } from "../stop_delivery/digest_runner.ts";
import type { StartedProcess, TeamLeadRecord, TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { catchUpTeamLeads } from "../team_lead_registry/missed_work.ts";
import { checkLeadName, freeLeadName } from "../team_lead_registry/lead_names.ts";
import { teamLeadRestarter } from "../team_lead_registry/restart_team_lead_tool.ts";
import { adoptTeamLeads, grantResetText, saveTeamLeadRecord } from "../team_lead_registry/team_lead_records.ts";
import { DEFAULT_MODELS } from "../model_settings/host_models.ts";
import { redactModels, type Redactor } from "../secret_sharing/secret_redaction.ts";
import { repoStart } from "../goal_delivery/repo_start.ts";
import { engineerGrant } from "../secret_sharing/engineer_grant.ts";
import { readConfig } from "../host_config/config_file.ts";
import { learnSecrets, learnWholeVault, secretNames } from "../secret_sharing/secret_vault.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { askEngineer } from "../waiting_lead/held_steer.ts";
import { type ReadState, waitingState } from "../waiting_lead/waiting_state.ts";
import { oversightTools } from "./oversight_tools.ts";
import { refusedCallGuard } from "./refused_call_guard.ts";
import { teamLeadMemory } from "./team_lead_memory.ts";

/** The authored prompt of the orchestrator, with the reply rules at their mark in its process part. */
export const ORCHESTRATOR_INSTRUCTIONS = readFileSync(new URL("../../../agents/orchestrator.md", import.meta.url), "utf8")
	.trim()
	// A function, so that a `$` in the rules stays as written.
	.replace("<!-- reply rules -->", () => readFileSync(new URL("../orchestrator_judgement/orchestrator_instructions.md", import.meta.url), "utf8").trim());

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
	/** The config file of the host (ADR-0060). The host reads it at each start of a team lead. Omitted: no config. */
	configFile?: string;
	now?(): number;
	/** The timers of the orchestrator's wake for board posts. */
	wake?: WakeOptions;
	/** The longest wait for the answer to a board call of a team lead, from its arrival. Omitted: 90 seconds. */
	boardBudgetMs?: number;
	observe?(event: OversightEvent): void;
};

/** A team lead that the host started: its task, its start time, the time of its newest stop, its newest Reading, how the reading of that stop stands, and whether a turn of it runs now. Times are ms since the epoch. */
export type StartedTeamLead = { childId: string; task: string; startedAt: number; lastStopAt?: number; newest?: ChildReading; reading?: ReadState; turnRunning?: true };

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
	/** The name of a team lead on the board. */
	leadName(childId: string): string | undefined;
	/** The team leads that this host started, in start order. */
	teamLeads(): StartedTeamLead[];
	/** What a steer of the engineer's press needs besides the harness and the id of the steer. */
	steering: Pick<SteerDeps, "state" | "route" | "ports" | "now" | "session" | "transcriptRef" | "post" | "start">;
	/** Start a team lead again when its process does not run. It shares one restart with `restart_team_lead`. */
	restartIfStopped(childId: string): Promise<"running" | "started">;
	/** Stop the timer of the rolling digest. */
	stopDigests(): void;
	/** The task that posts a held board post that the engineer allowed. */
	boardPress: HeldPostPressTask;
	/** Each secret value that the host holds becomes its marker. The web page and Telegram apply it to each text that they show or send. */
	redact(text: string): string;
};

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
	const currentHarness = () => {
		if (harness === undefined) throw new Error("The host has no harness yet");
		return harness;
	};
	const redact = (value: string) => options.secrets?.redactor.redact(value) ?? value;
	let leadBoard: ReturnType<typeof teamLeadBoard> | undefined;
	const remember = ({ childId, sessionFile, task, startedAt, name = freeLeadName(undefined, childId, memory.names.values()) }: TeamLeadRecord) => {
		memory.refs.set(childId, { route: "R2a", sessionFile });
		memory.started.set(childId, { childId, task, startedAt });
		memory.names.set(childId, name);
	};
	const startNamed = async (task: string, inputNames: string[] = [], { name: requested, note }: { name?: string; note?: string } = {}) => {
		checkLeadName(requested);
		const names = [...new Set([...secretNames(task), ...inputNames])];
		if (options.secrets !== undefined) await learnSecrets(ports, options.secrets, names);
		let saved = false;
		const save = async ({ childId, sessionFile, secrets = names, model }: StartedProcess) => {
			// No await between the choice of the name and `remember`, so concurrent starts get different names.
			const record = { childId, task, sessionFile, secrets, grantRule: 1 as const, startedAt: now(), name: freeLeadName(requested, childId, memory.names.values()), ...(model === undefined ? {} : { model }) };
			remember(record);
			await saveTeamLeadRecord(currentHarness(), record);
			saved = true;
		};
		const started = await route.start(task, { ...(options.secrets === undefined ? {} : { secrets: names }), ...(note === undefined ? {} : { note }), onStarted: save });
		// A route that does not call `onStarted` gets its record saved here.
		if (!saved) await save(started);
		const { childId, sessionFile } = started;
		await threads.open(childId);
		const address = [...(await leadAddresses(currentHarness()))].find(([, id]) => id === childId)![0];
		return { childId, sessionFile, name: memory.names.get(childId)!, address };
	};
	const startTeamLead = async (task: string, inputNames?: string[]) => {
		const { childId, sessionFile } = await startNamed(task, inputNames);
		return { childId, sessionFile };
	};
	const plainBoard = createBoard({ summary: false });
	const waiting = waitingState({ harness: currentHarness, route, now, redact });
	const restartIfStopped = teamLeadRestarter(route);
	const notifier: Notifier = {
		send: async (item) => {
			observe({ kind: "attention_opened", item });
			await options.notifier.send(item);
		},
	};
	const ask = (decision: GateDecision, steer: BoardSteer) => askEngineer({ harness: currentHarness(), state: memory.state, notifier, now }, decision, steer);
	const running = (childId: string) => route.running?.(childId) !== false;
	const leadName = (childId: string) => memory.names.get(childId);
	const wake = boardWake({ ...options.wake, now, redact, route: waiting, running, leadName, ask, state: memory.state, policy: () => options.policy?.current() });
	// Each post goes through this one `board` tool, so no post misses the outbox.
	const board = { ...plainBoard, tool: wake.tool(plainBoard.tool) };
	const threads = leadThreads({ board: plainBoard, name: (childId) => memory.names.get(childId), redact });
	const tools = oversightTools({
		board,
		...(options.policy === undefined ? {} : { policy: options.policy }),
		// The model may leave `secret:NAME` out of its task, so the start adds the names of the message that started the turn. A secret or a repo that
		// this message does not name starts nothing: a board post or a stop could have put it there.
		start: async (task, turn, { name, repo } = {}) => {
			const { config, error } = options.configFile === undefined ? { config: undefined, error: undefined } : readConfig(options.configFile);
			const repoAccess = config?.repoAccess ?? new Map<string, string[]>();
			const grant = await engineerGrant(currentHarness(), turn.conversationId, turn.context, repoAccess);
			const plan = repoStart({ task, repo, grant, repoAccess, configError: error, vault: options.secrets !== undefined });
			const lead = await startNamed(plan.task, plan.secrets, { name, note: plan.note });
			return { ...lead, ...(plan.access === undefined ? {} : { access: plan.access }) };
		},
		memory,
		ports,
		restart: restartIfStopped,
		steering: waiting,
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
		harness: currentHarness,
		codingHarness,
	});
	if (options.secrets !== undefined) await learnWholeVault(ports, { vaultDir: options.secrets.vaultDir, envFile: options.secrets.launch?.envFile, redactor: options.secrets.redactor });
	const registry = createRegistry();
	registry.install(tools);
	let rootId: ConversationId | undefined;
	const boardExtension = readOnlyBoard(board, (id) => id === rootId);
	registry.install(boardExtension);
	registry.install(refusedCallGuard);
	const boardPress = heldPostPressTask(board.tool);
	registry.install(defineExtension({ name: "held-post-press", tasks: [boardPress] }));
	const storage = await openNodeSqliteStorage(options.storeFile);
	harness = await Harness.open(storage, { models: withSeatModel(options.secrets === undefined ? (options.models ?? realModels([model])) : redactModels(options.models ?? realModels([model]), redact)), registry }, BACKGROUND_CONTEXT);
	board.bind(harness, storage);
	await waiting.start(memory);
	const agent = { extensions: [tools, boardExtension, refusedCallGuard], instructions: options.instructions ?? ORCHESTRATOR_INSTRUCTIONS };
	const root = await harness.root(BACKGROUND_CONTEXT, { agent: { model, ...agent } });
	// `root` sets the agent only when it makes the conversation, so a root of an older store gets the selection and the instructions here.
	await root.configure(agent, BACKGROUND_CONTEXT);
	rootId = root.id;
	leadBoard = teamLeadBoard({ harness, storage, board, extension: boardExtension, orchestratorId: root.id, redact, budgetMs: options.boardBudgetMs, leads: () => [...memory.names].map(([childId, name]) => ({ childId, name })), running: (childId) => route.running?.(childId) === true });
	threads.bind({ harness, orchestratorId: root.id, seats: leadBoard });
	const [opened, orchestratorId] = [harness, String(root.id)];
	await endInterruptedCalls(harness);
	// Before scheduling starts: a turn that runs again must know each stored team lead.
	const adopted: TeamLeadRecord[] = [];
	const take = (record: TeamLeadRecord) => {
		adopted.push(record);
		remember(record);
	};
	await adoptTeamLeads(harness, route, take, (reset) => admitHostInput(currentHarness(), String(root.id), grantResetText(reset), `grant-reset:${reset.childId}`));
	const digests = hostDigests({ ports, route, jobsRoot: options.jobsRoot, every: options.every, refs: memory.refs, redact });
	const stops = deliverStops({ harness: opened, orchestratorId, ports, session: codingHarness.session, logDir: digests.folder, copyDir: digests.copyFolder, memory, waiting, post: threads.postStop, now, redact, observe });
	route.onStop((stopped) => {
		digests.stopped(stopped.childId);
		return stops.stop(stopped);
	});
	route.onUnreadStop?.(stops.unread);
	// Before scheduling starts: no steer may start a lead while its session file is looked at.
	await catchUpTeamLeads({
		harness: opened,
		orchestratorId,
		ports,
		session: codingHarness.session,
		leads: adopted,
		savedStops: await waiting.savedStops(),
		records: () => (liveValues(options.storeFile, [AUTHORIZATION_RECORD_KIND]).get(AUTHORIZATION_RECORD_KIND) ?? []) as AuthorizationRecord[],
		stop: stops.stop,
		now,
		redact,
	});

	harness.resume();
	await reportInterruptedCalls(harness, String(root.id), redact);
	await wake.start(harness, String(root.id));
	route.onBoard?.(leadBoard);
	const host = {
		harness: opened,
		storage,
		orchestratorId,
		startTeamLead,
		leadName: (childId: string) => memory.names.get(childId),
		teamLeads: () =>
			[...memory.started.values()].map((lead): StartedTeamLead => ({
				...lead,
				...(memory.newest.has(lead.childId) ? { newest: memory.newest.get(lead.childId) } : {}),
				...(memory.reading.has(lead.childId) ? { reading: memory.reading.get(lead.childId) } : {}),
				...(route.turnRunning?.(lead.childId) === true ? { turnRunning: true } : {}),
			})),
		steering: { state: memory.state, route: waiting, ports, now, session: codingHarness.session, transcriptRef: (childId: string) => memory.refs.get(childId), post: threads.postSteer, start: restartIfStopped },
		restartIfStopped,
		stopDigests: digests.close,
		boardPress,
		redact,
	};
	// Not awaited: a press task may still run, and the host must not wait for it. A close of the host ends the wait.
	void settleEarlierPresses(host).catch((error: unknown) => console.error("A press of an earlier host run was not settled:", error));
	return host;
}
