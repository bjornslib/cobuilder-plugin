// The runnable web page: the oversight host of route R2a and the gateway in front of it, on this machine.
// Usage: node web_page_host.ts --store <file> [--policy <file>] [--config <file>] [--port 62600 | --socket <absolute path>] [--model <provider/model>] [--inspector-model <provider/model>] [--team-leads local|ssh:<name>] [--home <absolute path>] [--team-lead-task <text>] [--telegram-allow <id,id>] [--telegram-all-jobs <username>] [--report-at HH:MM] [--beat <file>] [--awake-after-work-minutes 120] [--awake-while-waiting-minutes 480]
// Models: model_settings/host_models.ts. For each, the config file of --config wins over the flag, and the flag (--model, --inspector-model, --pi-arg=--provider/--model for the team lead) wins over the
// PRIORITY_..._MODEL variable of this machine, which wins over that variable in the .env of the machine of the team leads, which wins over the default.
// Env: OPENROUTER_API_KEY (the orchestrator model, when its provider is openrouter), WEB_PAGE_TOKEN (the page token; a random one when unset).
// --socket <absolute path> serves the page on a Unix socket of mode 600 in place of TCP, so that a process that shares the loopback of the machine cannot
// reach it. It needs WEB_PAGE_TOKEN, because the host then prints the path of the socket and no token. It replaces the socket file of a killed host.
// --team-leads local runs the team leads on this machine; --team-leads ssh:<name> runs them on that ssh host, with the known hosts of
// team_lead_machine/known_hosts. Both need --sandbox. The orchestrator starts a team lead there as `pi --mode rpc` for a goal of the page.
// --home <absolute path on the team lead machine> is the priority-dev-vision folder there, and its .env is the default --env-file.
// --team-lead-task needs --team-leads and starts one team lead with the task. With neither, the host runs with no team lead.
// --vault-dir <absolute path on the team lead machine> (it needs --team-leads and --pi-path) turns on secrets by name: a goal or steer that holds secret:NAME
// starts the team lead with only the vault file NAME and the model key variables of --model-key-env <NAME,NAME> (default: each provider key that the .env holds when the host starts), read from the .env
// of that machine (--env-file <absolute path>, default the .env beside the vault folder), and the host redacts each value from everything that it shows.
// --repos-root <absolute path on the team lead machine> (it needs --sandbox) keeps one mirror of each repo that a goal names as repo:owner/name under its .host folder,
// and gives each such team lead its own clone of its repo on its own branch pl/<childId>.
// The host learns every vault file and every .env value when it starts. inspect_workspace starts its inspector through the same narrowed launch, so a given --model-key-env must also name the key of --inspector-model. --pi-path is the real pi program, and each --pi-arg is one argument for it.
// --policy names the policy file that the steer gate decides by, default <store file>.policy.json. A missing file gets a copy of
// core/policy_execution/priority-policy.json once. The host reads the file again at each decision, so a hand edit needs no restart.
// --config names the config file of the host (ADR-0060), default priority.yaml in the folder of the store. A missing default file gives no entry. A file that
// --config names must exist. The host refuses a file inside --jobs-root or --repos-root. It reads the file again at each start of a team lead.
// The Settings tab of the page writes its models, and each save adds one line to <store file>.config-changes.jsonl. The orchestrator model applies at the next host start.
// --telegram-allow names the Telegram user ids that the bot takes messages from. With TELEGRAM_BOT_TOKEN set, the host long polls the bot next
// to the web page, and the answer of the orchestrator goes back to the chat. TELEGRAM_API_URL replaces https://api.telegram.org (a test seam).
// A job that the engineer starts on Telegram sends each later message to him, each Escalate: answer, and each attention item to his chat.
// --telegram-all-jobs <username> (it needs --telegram-allow) sends the messages of every job, also of the web page, to the chat of that user.
// The host learns the chat when that user writes to the bot, and it holds the messages until then.
// --report-at HH:MM (host-local time, it needs --telegram-allow) sends the day report once a day: to the chat of the --telegram-all-jobs user, or else to
// each allowed sender. A host that was stopped at that time sends it at its start.
// --beat <file> makes the host write that file each minute while the team needs the machine: a turn or the orchestrator runs, the last work or message of
// the engineer is under --awake-after-work-minutes old, or a wait on him is under --awake-while-waiting-minutes old. The first check runs before the page URL is printed.
import { randomBytes } from "node:crypto";
import { posix } from "node:path";
import { register } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import type { HostModelSources, ModelInput } from "../model_settings/host_models.ts";
import type { TelegramSetting } from "../telegram_delivery/telegram_job_chat.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import type { TelegramGateway } from "./telegram_gateway.ts";
import type { AwakeLimits } from "../keep_awake/must_stay_awake.ts";

// The files of core/policy_execution import each other with no `.ts` ending, which plain Node does not resolve (probes/route_choice/run.md).
// This hook adds the ending to a relative import that Node cannot resolve. It must be registered before a module that imports core loads,
// so the host modules below load with import() after it.
register(
	'data:text/javascript,export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(/^\\.\\.?\\//.test(s))return n(s+".ts",c);throw e}}',
);

const DEFAULT_PORT = 62600;
const CORE_POLICY_FILE = fileURLToPath(new URL("../../../core/policy_execution/priority-policy.json", import.meta.url));
const USAGE =
	"usage: node web_page_host.ts --store <file> [--policy <file>] [--config <file>] [--port 62600 | --socket <absolute path>] [--model <provider/model>] [--inspector-model <provider/model>] [--team-leads local|ssh:<name>] [--home <absolute path>] [--team-lead-task <text>] [--telegram-allow <id,id>] [--telegram-all-jobs <username>] [--report-at HH:MM] [--beat <file>] [--awake-after-work-minutes 120] [--awake-while-waiting-minutes 480]";

/** The route and the port of a host with no team lead: nothing starts, and nothing runs on another machine. */
const NO_TEAM_LEAD: { route: TeamLeadRoute; ports: ProcessPort } = {
	route: {
		start: async () => {
			throw new Error("This host has no team lead route: start it with --team-leads local or ssh:<name>");
		},
		onStop: () => {},
		steer: async () => "refused",
		restart: async () => {},
	},
	ports: {
		run: async () => {
			throw new Error("This host has no machine for team leads");
		},
	},
};

type TeamLeadSetting = { teamLeads: "local" | `ssh:${string}`; home?: string; launch?: LaunchOptions; envFile?: string; jobsRoot?: string; reposRoot?: string } & Pick<ModelInput, "flags" | "config">;

/** The models that the host starts with, and the `fallback` of each one that the config file does not set. A model flag of `piArgs` is the flag of the team lead model. */
async function modelSources(input: ModelInput, config: ModelInput["config"], piArgs: string[]): Promise<{ sources: HostModelSources; fallback: HostModelSources }> {
	const [{ hostModelSources }, { piHarness }] = await Promise.all([import("../model_settings/host_models.ts"), import("../coding_harness/pi/pi_harness.ts")]);
	const fallback = hostModelSources(input);
	const flagged = piHarness.modelOf(fallback.teamLead.model, piArgs);
	if (flagged !== fallback.teamLead.model) fallback.teamLead = { model: flagged, source: "flag" };
	const set = hostModelSources({ ...input, config });
	return { sources: { ...fallback, ...(config?.orchestrator ? { orchestrator: set.orchestrator } : {}), ...(config?.teamLead ? { teamLead: set.teamLead } : {}) }, fallback };
}

/** The route R2a on the machine of the team leads (this machine, or an ssh host): Pi, and `priority read` from the copy of priority-dev on that machine. */
async function teamLeadsOn(o: TeamLeadSetting): Promise<{ route: TeamLeadRoute; ports: ProcessPort; sources: HostModelSources; fallback: HostModelSources; launch?: LaunchOptions }> {
	const { jobsRoot, reposRoot } = o;
	const [{ machineOver, localConnection, sshConnectionTo }, { createRpcTeamLeadRoute, DEFAULT_SESSION_DIR }, { stopReaderWrap }, { machineModelKeys, machineModelSettings }, { piHarness }] = await Promise.all([
		import("../team_lead_machine/team_lead_machine.ts"),
		import("../stop_delivery/rpc_team_lead_route.ts"),
		import("../stop_delivery/stop_reader_launch.ts"),
		import("../model_settings/host_models.ts"),
		import("../coding_harness/pi/pi_harness.ts"),
	]);
	const connection = o.teamLeads === "local"
		? localConnection({ home: process.env.HOME as string, path: process.env.PATH as string, locale: process.env.LANG ?? "C.UTF-8" })
		: sshConnectionTo({ host: o.teamLeads.slice("ssh:".length), knownHostsFile: fileURLToPath(new URL("../team_lead_machine/known_hosts", import.meta.url)) });
	const plain = machineOver(connection, "/tmp/priority-dev-remote-coding");
	for (const dir of [plain.folder, DEFAULT_SESSION_DIR]) await plain.makeFolder(dir);
	// With no --model-key-env, the keys are those that the .env of the machine holds.
	const launch = o.launch === undefined || o.launch.modelKeyEnv.length > 0 ? o.launch : { ...o.launch, modelKeyEnv: await machineModelKeys(plain.ports, o.envFile, o.home) };
	const input = { flags: o.flags, env: process.env, machine: await machineModelSettings(plain.ports, o.envFile, o.home) };
	const { sources, fallback } = await modelSources(input, o.config, o.launch?.piArgs ?? []);
	const machine = machineOver(connection, plain.folder, stopReaderWrap(fallback.stopReader.model, o.envFile, o.home));
	const route = createRpcTeamLeadRoute({
		machine,
		sessionDir: DEFAULT_SESSION_DIR,
		codingHarness: piHarness,
		// Not the model of the config file: the oversight host reads that one at each start.
		model: fallback.teamLead.model,
		...(jobsRoot === undefined ? {} : { jobsRoot }),
		...(launch === undefined ? {} : { launch }),
		...(reposRoot === undefined ? {} : { repos: { reposRoot } }),
		onError: (error, childId) => console.error(`[route error] ${childId}: ${String(error).slice(0, 300)}`),
	});
	return { route, ports: machine.ports, sources, fallback, launch };
}

/** The value of `--team-leads`: `local`, `ssh:<name>` with a name, or undefined without the option. */
function teamLeadsOf(value: string | undefined): TeamLeadSetting["teamLeads"] | undefined {
	if (value === undefined || value === "local") return value;
	if (/^ssh:.+$/.test(value)) return value as TeamLeadSetting["teamLeads"];
	throw new Error(`--team-leads must be local or ssh:<name>, not ${value}`);
}

/** The path of `--socket <absolute path>`, or undefined without the option. It excludes `--port`, and it needs WEB_PAGE_TOKEN: the host never prints a token for a socket. */
function socketOf(socket: string | undefined, port: string | undefined): string | undefined {
	if (socket === undefined) return undefined;
	if (port !== undefined) throw new Error("--socket and --port exclude each other: a host on a socket opens no TCP port");
	if (!socket.startsWith("/")) throw new Error(`--socket must be an absolute path, not ${socket}`);
	if (!process.env.WEB_PAGE_TOKEN) throw new Error("--socket needs WEB_PAGE_TOKEN: the host prints no token, so nobody could open the page");
	return socket;
}

/** The Telegram user ids of `--telegram-allow <id,id>`, or undefined without the option. */
function telegramAllowOf(value: string | undefined): Set<number> | undefined {
	if (value === undefined) return undefined;
	const ids = value.split(",").map((id) => id.trim());
	if (!ids.every((id) => /^\d+$/.test(id))) throw new Error(`--telegram-allow must be Telegram user ids split by commas, not ${value}`);
	return new Set(ids.map(Number));
}

/** The setting of `--telegram-all-jobs <username>`, or the setting with no all-jobs without the option. It needs `--telegram-allow`: the bot learns the chat of the user from an allowed sender. */
function telegramSettingOf(value: string | undefined, allow: Set<number> | undefined): TelegramSetting {
	if (value === undefined) return { allJobs: false };
	if (allow === undefined) throw new Error("--telegram-all-jobs needs --telegram-allow: the user must be an allowed sender");
	const username = value.replace(/^@/, "");
	if (!/^[A-Za-z0-9_]{1,32}$/.test(username)) throw new Error(`--telegram-all-jobs must be a Telegram username, not ${value}`);
	return { allJobs: true, username };
}

/** The time of day of `--report-at HH:MM`, or undefined without the option. It needs `--telegram-allow`: the report goes to an allowed chat. */
function reportAtOf(value: string | undefined, allow: Set<number> | undefined): { hour: number; minute: number } | undefined {
	if (value === undefined) return undefined;
	const [, hour, minute] = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value) ?? [];
	if (hour === undefined) throw new Error(`--report-at must be HH:MM from 00:00 to 23:59, not ${value}`);
	if (allow === undefined) throw new Error("--report-at needs --telegram-allow: the report goes to an allowed chat");
	return { hour: Number(hour), minute: Number(minute) };
}

/** The milliseconds of a flag that takes minutes, or of `fallback` minutes without the flag. */
function minutesOf(flag: string, value: string | undefined, fallback: number): number {
	if (value === undefined) return fallback * 60_000;
	if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`${flag} must be a number of minutes, not ${value}`);
	return Number(value) * 60_000;
}

/** The limits of `--awake-after-work-minutes` and `--awake-while-waiting-minutes`. */
function awakeLimitsOf(afterWork: string | undefined, whileWaiting: string | undefined): AwakeLimits {
	return { afterWorkMs: minutesOf("--awake-after-work-minutes", afterWork, 120), whileWaitingMs: minutesOf("--awake-while-waiting-minutes", whileWaiting, 480) };
}

type DailyReport = { at: { hour: number; minute: number }; storeFile: string };

/** Start the long polling of the Telegram bot in front of `host`, and the daily report when `report` is set. Without TELEGRAM_BOT_TOKEN, Telegram is off. */
async function startTelegram(host: OversightHost, allow: Set<number>, setting: TelegramSetting, report: DailyReport | undefined): Promise<TelegramGateway | undefined> {
	const token = process.env.TELEGRAM_BOT_TOKEN;
	if (!token) {
		console.log("Telegram is off: TELEGRAM_BOT_TOKEN is not set.");
		return undefined;
	}
	const [{ telegramBotApi }, { serveTelegram }] = await Promise.all([import("./telegram_channel.ts"), import("./telegram_gateway.ts")]);
	const api = telegramBotApi({ token, baseUrl: process.env.TELEGRAM_API_URL || undefined });
	console.log(`Telegram is on for ${allow.size} sender(s)${setting.allJobs ? `, and every job sends to @${setting.username}` : ""}.`);
	const gateway = await serveTelegram({ host, api, allow, setting });
	if (report === undefined) return gateway;
	const { startTelegramReport } = await import("./telegram_report.ts");
	const delivery = await startTelegramReport({ host, api, allow, setting, ...report });
	return {
		notifier: gateway.notifier,
		async close() {
			await delivery.close();
			await gateway.close();
		},
	};
}

/** Warn when `normalized`, the absolute form of `path`, is under /tmp. */
function warnUnderTmp(option: string, normalized: string, path: string): void {
	if (/^\/tmp(\/|$)/.test(normalized)) console.warn(`warning: ${option} ${path} is under /tmp, which does not survive a restart of the machine`);
}

async function main(): Promise<void> {
	const { values } = parseArgs({
		options: { store: { type: "string" }, policy: { type: "string" }, port: { type: "string" }, socket: { type: "string" }, model: { type: "string" }, "inspector-model": { type: "string" }, "team-leads": { type: "string" }, "team-lead-task": { type: "string" }, "telegram-allow": { type: "string" }, "telegram-all-jobs": { type: "string" }, "report-at": { type: "string" }, "vault-dir": { type: "string" }, "model-key-env": { type: "string" }, "env-file": { type: "string" }, "pi-path": { type: "string" }, "pi-arg": { type: "string", multiple: true }, sandbox: { type: "boolean" }, "jobs-root": { type: "string" }, "agent-template": { type: "string" }, "nvm-dir": { type: "string" }, "sandbox-ro": { type: "string", multiple: true }, "repos-root": { type: "string" }, config: { type: "string" }, home: { type: "string" }, beat: { type: "string" }, "awake-after-work-minutes": { type: "string" }, "awake-while-waiting-minutes": { type: "string" } },
	});
	if (values.store === undefined) throw new Error(USAGE);
	const storePath = posix.resolve(values.store);
	warnUnderTmp("--store", storePath, storePath);
	const telegramAllow = telegramAllowOf(values["telegram-allow"]);
	const telegramSetting = telegramSettingOf(values["telegram-all-jobs"], telegramAllow);
	const reportAt = reportAtOf(values["report-at"], telegramAllow);
	const awakeLimits = awakeLimitsOf(values["awake-after-work-minutes"], values["awake-while-waiting-minutes"]);
	const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
	if (!Number.isInteger(port) || port < 0) throw new Error(`--port must be a whole number, not ${values.port}`);
	const socket = socketOf(values.socket, values.port);
	const teamLeadsFlag = teamLeadsOf(values["team-leads"]);
	const task = values["team-lead-task"];
	if (task !== undefined && teamLeadsFlag === undefined) throw new Error("--team-lead-task needs --team-leads");
	const vaultDir = values["vault-dir"];
	const sandboxEnabled = values.sandbox === true;
	const jobsRoot = values["jobs-root"];
	const agentTemplateDir = values["agent-template"];
	const nvmDir = values["nvm-dir"];
	const sandboxReadOnly = values["sandbox-ro"] ?? [];
	const reposRoot = values["repos-root"];
	const home = values.home;
	for (const [option, paths] of [["--jobs-root", jobsRoot === undefined ? [] : [jobsRoot]], ["--agent-template", agentTemplateDir === undefined ? [] : [agentTemplateDir]], ["--nvm-dir", nvmDir === undefined ? [] : [nvmDir]], ["--sandbox-ro", sandboxReadOnly], ["--repos-root", reposRoot === undefined ? [] : [reposRoot]], ["--home", home === undefined ? [] : [home]]] as const) {
		for (const path of paths) {
			if (!path.startsWith("/")) throw new Error(`${option} must be an absolute path, not ${path}`);
			warnUnderTmp(option, posix.normalize(path), path);
		}
	}
	if (sandboxEnabled && jobsRoot === undefined) throw new Error("--sandbox needs --jobs-root");
	if (sandboxEnabled && vaultDir === undefined) throw new Error("--sandbox needs --vault-dir");
	if (sandboxEnabled && agentTemplateDir === undefined) throw new Error("--sandbox needs --agent-template");
	if (sandboxEnabled && nvmDir === undefined) throw new Error("--sandbox needs --nvm-dir");
	if (reposRoot !== undefined && !sandboxEnabled) throw new Error("--repos-root needs --sandbox: git runs only inside a sandbox");
	const { configFileOf } = await import("../host_config/config_path.ts");
	const configFile = configFileOf({ flag: values.config, storeFile: values.store, jobsRoot, reposRoot });
	if (vaultDir !== undefined && (values["pi-path"] === undefined || !vaultDir.startsWith("/"))) throw new Error("--vault-dir must be an absolute path, and it needs --pi-path");
	const modelKeyEnv = (values["model-key-env"] ?? "").split(",").map((name) => name.trim()).filter((name) => name !== "");
	const envFile = values["env-file"] ?? (home !== undefined ? posix.join(home, ".env") : vaultDir === undefined ? undefined : posix.join(posix.dirname(vaultDir), ".env"));
	const launchFlags = vaultDir === undefined ? undefined : {
		vaultDir, modelKeyEnv, envFile, piPath: values["pi-path"], piArgs: values["pi-arg"],
		...(sandboxEnabled ? { sandbox: { readOnly: sandboxReadOnly, nvmDir: nvmDir as string, agentTemplateDir: agentTemplateDir as string } } : {}),
	};
	const { readConfig } = await import("../host_config/config_file.ts");
	const { config, error: configError } = readConfig(configFile);
	if (configError !== undefined) console.error(`The config file gives no value: ${configError}`);
	const flags = { orchestrator: values.model, inspector: values["inspector-model"] };
	if (teamLeadsFlag !== undefined && !sandboxEnabled) throw new Error(`--team-leads ${teamLeadsFlag} needs --sandbox: each team lead works in its own job folder`);
	const teamLeads = teamLeadsFlag === undefined
		? { ...NO_TEAM_LEAD, launch: launchFlags, ...(await modelSources({ flags, env: process.env }, config.models, [])) }
		: await teamLeadsOn({ teamLeads: teamLeadsFlag, home, launch: launchFlags, envFile, jobsRoot, reposRoot, flags, config: config.models });
	const { route, ports, sources, fallback, launch } = teamLeads;
	const { modelsOf } = await import("../model_settings/host_models.ts");
	const models = modelsOf(sources);
	console.log(`models: ${Object.entries(models).map(([use, model]) => `${use}=${model}`).join(" ")}`);
	const [{ startOversightHost }, { serveWebPage, serveWebPageOnSocket }, { openPolicySource }, { createRedactor, DEFAULT_KEY_NAMES }, { keepAwake }, { openConfigSource }, { openModelCheck }, { piHarness }] = await Promise.all([
		import("../team_lead_oversight/oversight_host.ts"),
		import("./web_gateway.ts"),
		import("../policy_source/policy_source.ts"),
		import("../secret_sharing/secret_redaction.ts"),
		import("../keep_awake/keep_awake.ts"),
		import("../host_config/config_source.ts"),
		import("../host_config/model_check.ts"),
		import("../coding_harness/pi/pi_harness.ts"),
	]);
	const policy = openPolicySource({ file: values.policy ?? `${values.store}.policy.json`, defaultFile: CORE_POLICY_FILE, now: Date.now });
	const modelCheck = openModelCheck({ ports, codingHarness: piHarness, launch, env: process.env });
	let telegram: TelegramGateway | undefined;
	const host = await startOversightHost({
		storeFile: values.store,
		configFile,
		model: models.orchestrator,
		inspectorModel: models.inspector,
		route,
		ports,
		...(jobsRoot === undefined ? {} : { jobsRoot }),
		...(vaultDir === undefined || launch === undefined ? {} : { secrets: { vaultDir, launch, redactor: createRedactor({ keyNames: [...DEFAULT_KEY_NAMES, ...launch.modelKeyEnv] }) } }),
		...(teamLeadsFlag === undefined ? {} : { modelCheck }),
		policy,
		decider: { fetch, env: process.env },
		notifier: {
			send: async (item) => {
				console.log(`attention item: ${item.verdict} ${item.level} for ${item.childId ?? (item.kind === "question" ? "the orchestrator" : "a board post")}`);
				await telegram?.notifier.send(item);
			},
		},
	});
	const token = process.env.WEB_PAGE_TOKEN || randomBytes(24).toString("base64url");
	const settings = {
		source: openConfigSource({ file: configFile, changesFile: `${values.store}.config-changes.jsonl`, now: Date.now }),
		check: modelCheck,
		fallback,
		noSandbox: !sandboxEnabled,
		running: sources.orchestrator,
	};
	const page = { host, storeFile: values.store, token, policy, redact: host.redact, settings };
	const gateway = socket === undefined ? await serveWebPage({ ...page, port }) : await serveWebPageOnSocket(page, socket);
	const keeper = values.beat === undefined ? undefined : await keepAwake({ host, route, beatFile: values.beat, limits: awakeLimits });
	console.log("url" in gateway ? `Open the web page: ${gateway.url}#token=${encodeURIComponent(token)}` : `The web page is on the socket ${socket}`);
	const report = reportAt === undefined ? undefined : { at: reportAt, storeFile: values.store };
	telegram = telegramAllow === undefined ? undefined : await startTelegram(host, telegramAllow, telegramSetting, report);
	if (task !== undefined) console.log(`team lead started: ${(await host.startTeamLead(task)).childId}`);
	const stop = async () => {
		keeper?.close();
		host.stopDigests();
		await gateway.close();
		await telegram?.close();
		await route.close?.();
		await host.harness.close(BACKGROUND_CONTEXT);
		process.exit(0);
	};
	process.once("SIGINT", stop);
	process.once("SIGTERM", stop);
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
});
