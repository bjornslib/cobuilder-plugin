// The runnable web page: the oversight host of route R2a and the gateway in front of it, on this machine.
// Usage: node web_page_host.ts --store <file> [--policy <file>] [--port 62600] [--model ollama/deepseek-v4-pro:0813] [--team-leads lightning] [--team-lead-task <text>] [--telegram-allow <id,id>]
// Env: OLLAMA_API_KEY (the orchestrator model), WEB_PAGE_TOKEN (the page token; a random one when unset), PROBE_MACHINE and PROBE_MACHINE_USER
// (the ssh name and user of the machine of the team lead, default lightning). With --team-leads lightning, the host has the route to that machine,
// and the orchestrator starts a team lead there as `pi --mode rpc` (the way probes/route_choice/route_trial_probe.ts starts it) for a goal of the page.
// --team-lead-task implies the route and starts one team lead with the task. With neither, the host runs with no team lead.
// --policy names the policy file that the steer gate decides by, default <store file>.policy.json. A missing file gets a copy of
// core/policy_execution/priority-policy.json once. The host reads the file again at each decision, so a hand edit needs no restart.
// --telegram-allow names the Telegram user ids that the bot takes messages from. With TELEGRAM_BOT_TOKEN set, the host long polls the bot next
// to the web page, and the answer of the orchestrator goes back to the chat. TELEGRAM_API_URL replaces https://api.telegram.org (a test seam).
import { randomBytes } from "node:crypto";
import { register } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";

// The files of core/policy_execution import each other with no `.ts` ending, which plain Node does not resolve (probes/route_choice/run.md).
// This hook adds the ending to a relative import that Node cannot resolve. It must be registered before a module that imports core loads,
// so the host modules below load with import() after it.
register(
	'data:text/javascript,export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(/^\\.\\.?\\//.test(s))return n(s+".ts",c);throw e}}',
);

const DEFAULT_PORT = 62600;
const DEFAULT_MODEL = "ollama/deepseek-v4-pro:0813";
const CORE_POLICY_FILE = fileURLToPath(new URL("../../../core/policy_execution/priority-policy.json", import.meta.url));

/** The route and the port of a host with no team lead: nothing starts, and nothing runs on another machine. */
const NO_TEAM_LEAD: { route: TeamLeadRoute; ports: ProcessPort } = {
	route: {
		start: async () => {
			throw new Error("This host has no team lead route: start it with --team-leads lightning");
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

/** The route R2a on the machine of the team leads: Pi over ssh, and `priority read` from the copy of priority-dev on that machine. */
async function lightningTeamLeads(): Promise<{ route: TeamLeadRoute; ports: ProcessPort }> {
	const [{ remoteEnv }, { SESSION_DIR, wrapPriority }, { secondMachinePort }, { newestLeafId }, { createRpcTeamLeadRoute }] = await Promise.all([
		import("../../../probes/remote_coding/durable_lead_remote_tools.ts"),
		import("../../../probes/route_choice/route_trial_probe.ts"),
		import("../../../probes/route_choice/second_machine_port.ts"),
		import("../stop_delivery/child_reading.ts"),
		import("../stop_delivery/rpc_team_lead_route.ts"),
	]);
	const env = remoteEnv({ host: process.env.PROBE_MACHINE ?? "lightning", user: process.env.PROBE_MACHINE_USER ?? "s_01k9xgh7h66t2p78ew1t90t100" });
	for (const dir of [env.cwd, SESSION_DIR]) await env.createDir(dir, { recursive: true }, BACKGROUND_CONTEXT);
	const ports = secondMachinePort(env, wrapPriority);
	const route = createRpcTeamLeadRoute({
		env,
		sessionDir: SESSION_DIR,
		leafId: (file) => newestLeafId(ports, file),
		onError: (error, childId) => console.error(`[route error] ${childId}: ${String(error).slice(0, 300)}`),
	});
	return { route, ports };
}

/** The Telegram user ids of `--telegram-allow <id,id>`, or undefined without the option. */
function telegramAllowOf(value: string | undefined): Set<number> | undefined {
	if (value === undefined) return undefined;
	const ids = value.split(",").map((id) => id.trim());
	if (!ids.every((id) => /^\d+$/.test(id))) throw new Error(`--telegram-allow must be Telegram user ids split by commas, not ${value}`);
	return new Set(ids.map(Number));
}

/** Start the long polling of the Telegram bot in front of `host`. Without TELEGRAM_BOT_TOKEN, Telegram is off. */
async function startTelegram(host: Pick<OversightHost, "harness" | "orchestratorId">, allow: Set<number>): Promise<{ close(): Promise<void> } | undefined> {
	const token = process.env.TELEGRAM_BOT_TOKEN;
	if (!token) {
		console.log("Telegram is off: TELEGRAM_BOT_TOKEN is not set.");
		return undefined;
	}
	const [{ telegramBotApi }, { serveTelegram }] = await Promise.all([import("./telegram_channel.ts"), import("./telegram_gateway.ts")]);
	const api = telegramBotApi({ token, baseUrl: process.env.TELEGRAM_API_URL || undefined });
	console.log(`Telegram is on for ${allow.size} sender(s).`);
	return serveTelegram({ host, api, allow });
}

async function main(): Promise<void> {
	const { values } = parseArgs({
		options: { store: { type: "string" }, policy: { type: "string" }, port: { type: "string" }, model: { type: "string" }, "team-leads": { type: "string" }, "team-lead-task": { type: "string" }, "telegram-allow": { type: "string" } },
	});
	if (values.store === undefined) throw new Error("usage: node web_page_host.ts --store <file> [--policy <file>] [--port 62600] [--model <provider/model>] [--team-leads lightning] [--team-lead-task <text>] [--telegram-allow <id,id>]");
	const telegramAllow = telegramAllowOf(values["telegram-allow"]);
	const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
	if (!Number.isInteger(port) || port < 0) throw new Error(`--port must be a whole number, not ${values.port}`);
	if (values["team-leads"] !== undefined && values["team-leads"] !== "lightning") throw new Error(`--team-leads must be lightning, not ${values["team-leads"]}`);
	const task = values["team-lead-task"];
	const teamLeads = task === undefined && values["team-leads"] === undefined ? NO_TEAM_LEAD : await lightningTeamLeads();
	const [{ startOversightHost }, { serveWebPage }, { openPolicySource }] = await Promise.all([
		import("../team_lead_oversight/oversight_host.ts"),
		import("./web_gateway.ts"),
		import("../policy_source/policy_source.ts"),
	]);
	const policy = openPolicySource({ file: values.policy ?? `${values.store}.policy.json`, defaultFile: CORE_POLICY_FILE, now: Date.now });
	const host = await startOversightHost({
		storeFile: values.store,
		model: values.model ?? DEFAULT_MODEL,
		...teamLeads,
		policy,
		decider: { fetch, env: process.env },
		notifier: { send: async (item) => console.log(`attention item: ${item.verdict} ${item.level} for ${item.childId}`) },
	});
	const token = process.env.WEB_PAGE_TOKEN || randomBytes(24).toString("base64url");
	const gateway = await serveWebPage({ host, storeFile: values.store, token, port, policy });
	console.log(`Open the web page: ${gateway.url}#token=${encodeURIComponent(token)}`);
	const telegram = telegramAllow === undefined ? undefined : await startTelegram(host, telegramAllow);
	if (task !== undefined) console.log(`team lead started: ${(await host.startTeamLead(task)).childId}`);
	const stop = async () => {
		await gateway.close();
		await telegram?.close();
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
