import { readdir, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Models } from "@earendil-works/pi-ai/models";
import { expect } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { exportOf } from "./host_modules.ts";
import { fakeNotifier } from "./attention_modules.ts";
import { GOAL_INTRO } from "./goal_model.ts";
import { INSPECTION_ANSWER, inspectionProcessPort, type PiReply, type PortCall } from "./inspection_modules.ts";
import { fakeRoute, loadStartOversightHost, type OversightHost, toolResultTexts } from "./oversight_modules.ts";
import { SCRIPTED_MODEL } from "./scripted_model.ts";
import { CHILD_ID, loadReplyAskGate, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "./steer_gate_modules.ts";
import type { SeenStop } from "./steering_model.ts";
import { fakeTelegramApi, textUpdate } from "./telegram_channel_modules.ts";
import { expectSoon, jobModel, loadServeTelegramJobs, sentTo, type StopAnswer, type TelegramJobGateway } from "./telegram_delivery_modules.ts";
import type { TeamLeadRoute } from "./stop_delivery_modules.ts";
import { loadServeWebPage, type WebGateway, type WebPageState } from "./web_channel_modules.ts";

/**
 * The pinned contract of secret_sharing/ (slice 24, Secrets by name, epic E8).
 *
 * The vault is a folder on the machine of the team leads, one file for each secret, named NAME, mode 600. The host reads a vault file with
 * `ports.run(["cat", "<vaultDir>/<NAME>"], ...)`. The value of a secret is the text of its file without the final line break.
 *
 * secret_vault.ts:
 *   - `secretNames(text)`: the NAME of each `secret:NAME` in a goal or a steer, in the order of first use, once each. NAME is the whole token
 *     `[A-Z][A-Z0-9_]*`: `secret:Api_Token` and `secret:token` name nothing.
 *   - `readVaultSecrets(ports, { vaultDir, names })`: one `cat` for each name and no other command. It gives the value of each name that the vault holds
 *     in `values`, and the names that it does not hold in `missing` (a `cat` that exits with a non-zero code).
 *
 * secret_redaction.ts:
 *   - `createRedactor({ env?, keyNames? })`: a Redactor. The value of each name of `keyNames` in `env` (default process.env) is a host key value, which the
 *     redactor holds from the start as `[secret]`. A name that `env` does not set adds nothing.
 *   - `redactor.add(values)`: a value is a string (host key value, redacted as `[secret]`) or `{ name, value }` (redacted as `[secret:NAME]`).
 *     A value of fewer than 8 characters is never redacted. `redactor.redact(text)` turns each occurrence of each held value into its marker.
 *
 * team_lead_launch.ts:
 *   - `teamLeadArgv({ names, vaultDir, modelKeyEnv, sessionFile, envFile?, piPath?, piArgs? })`: `["bash", "-c", <script>]`. The script puts into the
 *     environment of pi the files `<vaultDir>/<NAME>` of `names`, and the variables of `modelKeyEnv` (for a team lead with the board extension, the provider keys go on fd 3 instead) that it reads by name from `envFile` (a dotenv file,
 *     default `$HOME/priority-dev-vision/.env`), and nothing else of either. It never runs the text of a file. Then it execs `piPath` (default `pi`) with
 *     `--mode rpc --session <sessionFile>` and `piArgs`. A name or a key name that is not `[A-Z][A-Z0-9_]*` throws. No value is in the argv.
 *   - stop_delivery/rpc_team_lead_route.ts takes `launch?: { vaultDir, modelKeyEnv, envFile?, piPath?, piArgs? }`. With it, each team lead starts (and restarts)
 *     with `teamLeadArgv({ names: secretNames(task), sessionFile, ...launch })`. Without it, the argv is `pi --mode rpc --session <file>`.
 *
 * team_lead_oversight/oversight_host.ts: `startOversightHost` takes `secrets?: { vaultDir, redactor }`, and the host has `redact(text)`.
 *   - `startTeamLead(task)` with names in the task: the host reads those vault files through `ports` and no other. A name that the vault does not hold throws
 *     an error that names it, before the route starts anything. A name that it holds adds the value to the redactor as `{ name, value }`.
 *   - Redacted before the orchestrator model or the store sees them: the quoted stop of a team lead (its Reading and its last response), the result of
 *     `session_transcript`, the result of `inspect_workspace`.
 *   - `host.redact` is what the web page (`/api/state`) and the Telegram gateway (answers, outbox, attention items) apply to each text that they show or send.
 *   - The secret names of `startTeamLead` are the names in the task and the names in the engineer input that the orchestrator answers in that turn (a goal, a
 *     web answer, or a Telegram message), each once. The host reads those vault files, and the route starts the team lead with them. A name of an older input is not used.
 *   - `secrets` may also hold `launch: LaunchOptions`. When `startOversightHost` returns, the redactor holds the value of every file of `vaultDir` (listed with
 *     `ls <vaultDir>` or `find <vaultDir>`, shown as `[secret:NAME]`) and of every `NAME=value` line of the `.env` at `launch.envFile` (`export` and one pair of quotes
 *     dropped, shown as `[secret]`). A missing folder or file adds nothing and does not fail the start. With `launch`, `inspect_workspace` runs its inspector as
 *     `bash -c <script>`, which holds the model key names, `launch.piPath`, and the inspector flags, and no vault name or value.
 *   - createRedactor's default key names also hold TELEGRAM_BOT_TOKEN and WEB_PAGE_TOKEN.
 */
export type SecretValue = string | { name: string; value: string };
export type Redactor = { redact(text: string): string; add(values: SecretValue[]): void };
export type CreateRedactor = (o?: { env?: Record<string, string | undefined>; keyNames?: string[] }) => Redactor;
export type SecretNames = (text: string) => string[];
export type ReadVaultSecrets = (ports: ProcessPort, o: { vaultDir: string; names: string[] }) => Promise<{ values: Record<string, string>; missing: string[] }>;
export type LaunchOptions = { vaultDir: string; modelKeyEnv: string[]; envFile?: string; piPath?: string; piArgs?: string[] };
export type TeamLeadArgv = (o: LaunchOptions & { names: string[]; sessionFile: string }) => string[];

export const loadCreateRedactor = () => exportOf<CreateRedactor>("../secret_sharing/secret_redaction.ts", "createRedactor");
export const loadSecretNames = () => exportOf<SecretNames>("../secret_sharing/secret_vault.ts", "secretNames");
export const loadReadVaultSecrets = () => exportOf<ReadVaultSecrets>("../secret_sharing/secret_vault.ts", "readVaultSecrets");
export const loadTeamLeadArgv = async (): Promise<TeamLeadArgv> => {
	const real = await exportOf<(o: Parameters<TeamLeadArgv>[0] & { codingHarness: CodingHarnessAdapter }) => string[]>("../secret_sharing/team_lead_launch.ts", "teamLeadArgv");
	return (o) => real({ codingHarness: piHarness, ...o });
};

export const VAULT_DIR = "/home/lightning/vault";
export const TOKEN_NAME = "API_TOKEN";
export const TOKEN = "tok-live-9f3a77c1d2";
export const OTHER_NAME = "DB_PASSWORD";
export const OTHER_VALUE = "db-pass-5d8e41ab07";
export const KEY_VALUE = "or-v1-4c9be07a55d1e8";
export const vaultFile = (name: string) => `${VAULT_DIR}/${name}`;

/** The vault of the fake machine: two secrets, each file with a final line break, as `echo value > file` writes it. */
export const VAULT_FILES: Record<string, string> = { [vaultFile(TOKEN_NAME)]: `${TOKEN}\n`, [vaultFile(OTHER_NAME)]: `${OTHER_VALUE}\n` };

const WEB_TOKEN = "secret-web-token-77d1";
export const ENGINEER = 4242;
export const CHAT = 4242;

const QUESTION_STOP = JSON.parse(readFileSync(join(import.meta.dirname, "..", "orchestrator_judgement", "fixtures", "stops", "question-needs-human.json"), "utf8")) as Record<string, unknown>;

export type SecretHostOptions = {
	storeFile: string;
	redactor: Redactor;
	onStop(stop: SeenStop, index: number): StopAnswer;
	/** The text that the team lead printed at its stop: it is in its last response, in the digest of the Reading, and in the raw session file. Default: nothing. */
	printed?: string;
	/** What the fake `pi` of the inspector prints. */
	pi?: PiReply;
	/** Run the rule orchestrator-reply as ASK, so a reply of the orchestrator opens an attention item. */
	replyAsk?: boolean;
	/** Vault files of the fake machine. Default: VAULT_FILES. */
	vault?: Record<string, string>;
	/** The orchestrator model. Default: the job model, which starts one team lead with each goal and answers each stop with `onStop`. */
	models?: Models;
	/** The route of the host. Default: the fake route, with a job folder for its one team lead. */
	route?: TeamLeadRoute;
	/** The launch setting of the host (`secrets.launch`). With it, the host also reads the `.env` at `launch.envFile`, and the inspector starts through the narrowed launch. Default: none. */
	launch?: LaunchOptions;
	/** The text of the `.env` file at `launch.envFile` on the fake machine. Default: no such file. */
	envText?: string;
	/** The config file of the host (slice 34, ADR-0066). Default: none. */
	configFile?: string;
};

export type OpenedSecretHost = {
	host: OversightHost & { redact(text: string): string };
	/** The fake route: the tasks that it started, the steers that it got, and `stop(leafId)`, a stop of the team lead. */
	fake: { started: string[]; steered: { childId: string; text: string }[]; stop(leafId: string): Promise<void> };
	/** Every command that the host ran on the fake machine, in order. */
	portCalls: { argv: string[]; cwd: string; timeoutMs: number }[];
	/** The number of commands that the host had run on the fake machine when `startOversightHost` returned. */
	startCalls: number;
	/** The stops that the orchestrator model saw, in order. `block` is the whole text of the input. */
	seen: SeenStop[];
	logged: string[];
	notifications: { sent: object[] };
	telegram: { sent: { chat_id: number; text: string }[] };
	webGoal(goal: string, requestId?: string): Promise<void>;
	telegramGoal(goal: string): Promise<void>;
	state(): Promise<WebPageState>;
	toolResults(): Promise<string[]>;
	storeBytes(): Promise<string>;
	close(): Promise<void>;
};

/**
 * The fake machine of `openSecretHost`: the commands of `inspectionProcessPort`, and three more that it records in `machine.calls`:
 *   - `ls <dir>`: the names of the files of `files` that sit in `dir`, one for each line; exit 2 when no file sits there.
 *   - `find <dir> ...`: the full paths of those files, one for each line; exit 1 when no file sits there.
 *   - `bash -c <script> ...`: a narrowed launch or a folder-scoped `pi` run, recorded with its raw argv.
 */
function machineWith(machine: { port: ProcessPort; calls: PortCall[] }, files: Record<string, string>, reply: PiReply): ProcessPort {
	const inDir = (dir: string) => Object.keys(files).filter((path) => path.startsWith(`${dir.replace(/\/$/, "")}/`) && !path.slice(dir.length + 1).includes("/"));
	return {
		async run(argv, options) {
			const record = () => machine.calls.push({ argv: [...argv], cwd: options.cwd, timeoutMs: options.timeoutMs });
			if (argv[0] === "ls" || argv[0] === "find") {
				record();
				const dir = argv[0] === "find" ? (argv[1] as string) : (argv.at(-1) as string);
				const found = inDir(dir);
				if (found.length === 0) return { exitCode: argv[0] === "ls" ? 2 : 1, stdout: "", stderr: `${argv[0]}: ${dir}: No such file or directory` };
				return { exitCode: 0, stdout: `${found.map((path) => (argv[0] === "ls" ? path.slice(dir.replace(/\/$/, "").length + 1) : path)).join("\n")}\n`, stderr: "" };
			}
			if (argv[0] === "bash" && argv[1] === "-c") {
				record();
				if (reply === "throw") throw new Error("the command timed out");
				return { stderr: "", ...reply };
			}
			return machine.port.run(argv, options);
		},
	};
}

/**
 * One oversight host on `storeFile` with the vault, the fake route, the fake machine, the job model, the web page, and the Telegram gateway.
 * The fake machine holds the vault files, a session file at the stop m4 (and m5, which holds `printed`), and a `pi` for the inspector.
 */
export async function openSecretHost(o: SecretHostOptions): Promise<OpenedSecretHost> {
	const startOversightHost = await loadStartOversightHost();
	const printed = o.printed ?? "nothing special";
	const files: Record<string, string> = {
		...(o.vault ?? VAULT_FILES),
		...(o.launch?.envFile === undefined || o.envText === undefined ? {} : { [o.launch.envFile]: o.envText }),
		[TEAM_LEAD_FILE]: sessionTextAt([messageLine("m5", "m4", "assistant", [{ type: "text", text: `Deploy printed ${printed} to the log.` }])]),
	};
	const readOutput = { ...structuredClone(QUESTION_STOP), leaf_id: "m4", digest: { ran: `The agent printed ${printed}.`, result: "The deploy ran.", open_items: [], decisions: [] } };
	const reply = o.pi ?? { exitCode: 0, stdout: `${INSPECTION_ANSWER}\n` };
	const machine = inspectionProcessPort(files, reply, readOutput);
	const ports = machineWith(machine, files, reply);
	const fake = fakeRoute();
	const notifications = await fakeNotifier(o.storeFile);
	const telegram = fakeTelegramApi();
	const logged: string[] = [];
	let gateway: TelegramJobGateway | undefined;
	const notifier = {
		async send(item: Parameters<typeof notifications.notifier.send>[0]) {
			await notifications.notifier.send(item);
			await gateway?.notifier?.send(item);
		},
	};
	const gate = o.replyAsk === true ? await loadReplyAskGate() : undefined;
	const seen: SeenStop[] = [];
	const model = jobModel((stop, index) => {
		seen.push(stop);
		return o.onStop(stop, index);
	});
	const host = await startOversightHost({
		storeFile: o.storeFile,
		model: SCRIPTED_MODEL,
		models: o.models ?? model.models,
		// Slice 9: the inspector runs in the folder that the route names.
		route: o.route ?? { ...fake.route, workFolder: (childId: string) => (childId === CHILD_ID ? "/teamspace/jobs/team-lead-1/work" : undefined) },
		ports,
		notifier,
		secrets: { vaultDir: VAULT_DIR, redactor: o.redactor, ...(o.launch === undefined ? {} : { launch: o.launch }) },
		...(gate === undefined ? {} : { gate }),
		...(o.configFile === undefined ? {} : { configFile: o.configFile }),
	} as Parameters<typeof startOversightHost>[0]);
	const startCalls = machine.calls.length;
	const web: WebGateway = await (await loadServeWebPage())({ host, storeFile: o.storeFile, token: WEB_TOKEN, port: 0 });
	gateway = await (await loadServeTelegramJobs())({ host, api: telegram.api, allow: new Set([ENGINEER]), log: (line) => logged.push(line), storeFile: o.storeFile });
	const call = (path: string, init: RequestInit = {}) => fetch(new URL(path, web.url), { ...init, headers: { authorization: `Bearer ${WEB_TOKEN}`, "content-type": "application/json" } });
	const { harness, orchestratorId } = host;
	let closed = false;
	return {
		host: host as typeof host & { redact(text: string): string },
		fake,
		portCalls: machine.calls,
		startCalls,
		seen,
		logged,
		notifications,
		telegram,
		/** The engineer writes a goal on the web page. */
		async webGoal(goal: string, requestId = "g1") {
			expect((await call("/api/answer", { method: "POST", body: JSON.stringify({ text: `${GOAL_INTRO}${goal}`, requestId }) })).status).toBe(200);
		},
		/** The engineer writes a goal on Telegram, and the orchestrator answers it once. */
		async telegramGoal(goal: string) {
			telegram.push(textUpdate(8001, ENGINEER, `${GOAL_INTRO}${goal}`, CHAT));
			await expectSoon(
				async () => sentTo(telegram.sent, CHAT),
				(texts) => texts.length >= 1,
				"the answer to the Telegram goal reaches the chat",
			);
		},
		async state(): Promise<WebPageState> {
			return (await call("/api/state")).json() as Promise<WebPageState>;
		},
		/** The text of each tool result of the orchestrator conversation, in order. */
		toolResults: () => toolResultTexts(harness, orchestratorId),
		/** The bytes of every file of the folder of the store (the store, and its -wal and -shm files), as one text. */
		async storeBytes(): Promise<string> {
			const dir = dirname(o.storeFile);
			const names = await readdir(dir);
			return (await Promise.all(names.map((name) => readFile(join(dir, name)).then((bytes) => bytes.toString("latin1"))))).join("\n");
		},
		async close() {
			if (closed) return;
			closed = true;
			await gateway?.close();
			await web.close();
			await harness.close(BACKGROUND_CONTEXT);
		},
	};
}


/** Wait until the model has seen `count` stops. */
export const seenStops = (o: OpenedSecretHost, count: number) =>
	expectSoon(
		async () => o.seen,
		(stops) => stops.length >= count,
		`the orchestrator model saw ${count} stop(s)`,
	);
