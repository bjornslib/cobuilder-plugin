// The real web page on a fake team lead machine, for a check by hand: the gateway, the oversight host, the config file, and the model check are the real ones.
// No team lead starts and nothing leaves this machine, unless a message is sent on the page. The fake machine lists the two models of PI_MODELS, and no other one.
// Usage: node web_page_preview.ts [--port 62810] [--dir <folder>]. The folder holds priority.yaml, the store, and the change log. It prints the URL with the token "preview".
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { modelTable, openRouterList, readsOpenRouter } from "./fake_team_lead_machine.ts";

// As in web_page_host.ts: core imports its files with no `.ts` ending, so the host modules load with import() after this hook.
register('data:text/javascript,export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(/^\\.\\.?\\//.test(s))return n(s+".ts",c);throw e}}');

const PI_MODELS = ["openrouter/z-ai/glm-5.4", "openrouter/mistralai/mistral-5-flash"];
const FILE = "# the preview file\nversion: 1\nmodels:\n  team_lead: openrouter/z-ai/glm-5.4 # cheap\n";

const ports: ProcessPort = {
	run: async (argv) => ({ exitCode: 0, stdout: readsOpenRouter(argv) ? openRouterList([]) : modelTable(PI_MODELS), stderr: "" }),
};

const { values } = parseArgs({ options: { port: { type: "string" }, dir: { type: "string" } } });
const dir = values.dir ?? mkdtempSync(join(tmpdir(), "web-page-preview-"));
mkdirSync(dir, { recursive: true });
const file = join(dir, "priority.yaml");
if (!existsSync(file)) writeFileSync(file, FILE);
const storeFile = join(dir, "store.sqlite");

const [{ startOversightHost }, { serveWebPage }, { openConfigSource }, { openModelCheck }, { piHarness }, { hostModelSources }] = await Promise.all([
	import("../team_lead_oversight/oversight_host.ts"),
	import("../engineer_channels/web_gateway.ts"),
	import("../host_config/config_source.ts"),
	import("../host_config/model_check.ts"),
	import("../coding_harness/pi/pi_harness.ts"),
	import("../model_settings/host_models.ts"),
]);
const fallback = hostModelSources({ env: {} });
const host = await startOversightHost({
	storeFile,
	configFile: file,
	model: fallback.orchestrator.model,
	route: { start: async () => Promise.reject(new Error("The preview starts no team lead")), onStop: () => {}, steer: async () => "refused", restart: async () => {} },
	ports,
	notifier: { send: async () => {} },
});
const gateway = await serveWebPage({
	host,
	storeFile,
	token: "preview",
	port: values.port === undefined ? 62810 : Number(values.port),
	settings: {
		source: openConfigSource({ file, changesFile: `${storeFile}.config-changes.jsonl`, now: Date.now }),
		check: openModelCheck({ ports, codingHarness: piHarness, env: { OPENROUTER_API_KEY: "placeholder-key" } }),
		fallback,
	},
});
console.log(`Open the web page: ${gateway.url}#token=preview\nThe config file: ${file}`);
