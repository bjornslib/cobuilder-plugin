import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { modelTable, openRouterList, readsOpenRouter } from "../test_support/fake_team_lead_machine.ts";
import { loadOpenConfigSource, loadOpenModelCheck, type ModelField } from "../test_support/host_config_modules.ts";
import { fakeRoute, loadStartOversightHost, type OversightHostOptions } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { context } from "../test_support/transcript_reader.ts";
import { loadServeWebPage, type WebGateway } from "../test_support/web_channel_modules.ts";

// Slice 17, One config file sets the models, and the page edits it: `settings` of GET /api/state and POST /api/settings. A real gateway, a real
// config file, the real model check on a fake port, and the oversight host with a fake route.

const TOKEN = "settings-token-5c1d88";
const NOW = 1_700_000_000_000;
const FLASH = "openrouter/mistralai/mistral-5-flash";
const FILE = "# the file of the studio\nversion: 1\nrepo_access:\n  Acme/Site: [API_TOKEN]\nrepos:\n  - acme/site\nmodels:\n  team_lead: openrouter/z-ai/glm-5.4 # cheap\n";
const FALLBACK = { orchestrator: { model: "openrouter/f/orch", source: "env file" }, teamLead: { model: "openrouter/f/lead", source: "flag" } };

type Value = { value?: string; model: string; source: string };
type Settings = { hash: string; error?: string; models: Record<ModelField, Value>; repos: string[]; changes: { time: number; changed: string[] }[] };

let dir: string;
const harnesses: Harness[] = [];
const gateways: WebGateway[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-gateway-settings-"));
});

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

/** A host and its page in the folder `name`, with the config file `text` there. */
async function openHost(text: string | null = FILE, name = "one") {
	const folder = join(dir, name);
	await mkdir(folder, { recursive: true });
	const storeFile = join(folder, "store.sqlite");
	const file = join(folder, "priority.yaml");
	if (text !== null) await writeFile(file, text);
	const source = (await loadOpenConfigSource())({ file, changesFile: `${storeFile}.config-changes.jsonl`, now: () => NOW });
	const check = (await loadOpenModelCheck())({
		ports: { run: async (argv) => ({ exitCode: 0, stdout: readsOpenRouter(argv) ? openRouterList(["mistralai/mistral-5-flash"]) : modelTable(["openrouter/z-ai/glm-5.4", "openrouter/s/a"]), stderr: "" }) },
		codingHarness: piHarness,
		env: { OPENROUTER_API_KEY: "placeholder-key" },
	});
	const fake = fakeRoute();
	const host = await (await loadStartOversightHost())({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models, route: fake.route, ports: fakeProcessPort({}, {}).port, notifier: (await fakeNotifier(storeFile)).notifier, configFile: file } as OversightHostOptions);
	harnesses.push(host.harness);
	const serveWebPage = await loadServeWebPage();
	const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0, settings: { source, check, fallback: FALLBACK } } as Parameters<typeof serveWebPage>[0]);
	gateways.push(gateway);
	const base = `http://127.0.0.1:${gateway.port}`;
	const settings = async () => ((await (await fetch(`${base}/api/state`, { headers: { authorization: `Bearer ${TOKEN}` } })).json()) as { settings: Settings }).settings;
	const post = async (body: unknown, token = TOKEN) => {
		const res = await fetch(`${base}/api/settings`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
		return { status: res.status, body: (await res.json()) as { error?: string; field?: string; settings?: Settings } };
	};
	/** Save `models` with the hash that the page reads now. */
	const save = async (models: Partial<Record<ModelField, unknown>>) => post({ hash: (await settings()).hash, models });
	return { host, fake, file, source, settings, post, save, text: () => readFile(file, "utf8") };
}

describe("GET /api/state settings", () => {
	it("gives each model with its value in the file and its source, the repos, and no change at first", async () => {
		const o = await openHost();
		const settings = await o.settings();
		expect(settings.models).toEqual({
			orchestrator: { model: "openrouter/f/orch", source: "env file" },
			teamLead: { value: "openrouter/z-ai/glm-5.4", model: "openrouter/z-ai/glm-5.4", source: "config" },
			subAgent: { model: "openrouter/z-ai/glm-5.4", source: "config" },
		});
		expect(settings.repos).toEqual(["acme/site"]);
		expect(settings.changes).toEqual([]);
		expect(settings.error).toBeUndefined();
	});

	it("gives the fallback of each model with no file", async () => {
		const o = await openHost(null);
		const { models } = await o.settings();
		expect(models.teamLead).toEqual(FALLBACK.teamLead);
		expect(models.subAgent).toEqual(FALLBACK.teamLead);
	});

	it("shows the same values on a second host with a copy of the file", async () => {
		const first = await openHost();
		const folder = join(dir, "two");
		await mkdir(folder);
		await copyFile(first.file, join(folder, "priority.yaml"));
		const second = await openHost(await first.text(), "two");
		const [a, b] = [await first.settings(), await second.settings()];
		expect([b.hash, b.models, b.repos]).toEqual([a.hash, a.models, a.repos]);
	});
});

describe("POST /api/settings", () => {
	it("writes the value to the file, and the next new team lead runs on it", async () => {
		const o = await openHost();
		const saved = await o.save({ teamLead: FLASH });
		expect(saved.status).toBe(200);
		expect(saved.body.settings?.models.teamLead).toEqual({ value: FLASH, model: FLASH, source: "config" });
		const text = await o.text();
		for (const kept of ["# the file of the studio", "# cheap", "- acme/site", `team_lead: ${FLASH}`]) expect(text).toContain(kept);
		expect(text).toMatch(/Acme\/Site: \[ ?API_TOKEN ?\]/);
		expect((await o.settings()).changes).toEqual([{ time: NOW, author: "engineer", changed: ["teamLead"] }]);
		await o.host.startTeamLead("Fix the reader");
		expect(o.fake.startOptions.at(-1)?.model).toBe(FLASH);
	});

	it.each<ModelField>(["orchestrator", "teamLead", "subAgent"])("refuses an unlisted %s model with the cause, and writes nothing", async (field) => {
		const o = await openHost();
		const refused = await o.save({ [field]: "openai/gpt-example" });
		expect(refused.status).toBe(400);
		expect(refused.body.field).toBe(field);
		expect(refused.body.error).toContain("openai");
		expect(await o.text()).toBe(FILE);
		expect((await o.settings()).changes).toEqual([]);
	});

	it("writes no value of a body where one model is refused", async () => {
		const o = await openHost();
		expect((await o.save({ teamLead: FLASH, subAgent: "openrouter/no/such" })).status).toBe(400);
		expect(await o.text()).toBe(FILE);
	});

	it.each([
		["a field of the body", (hash: string) => ({ hash, models: { teamLead: FLASH }, repo_access: { "acme/site": ["DB_PASSWORD"] } }), "repo_access"],
		["a field of the models", (hash: string) => ({ hash, models: { teamLead: FLASH, team_leed: FLASH } }), "team_leed"],
		["a model that is no text", (hash: string) => ({ hash, models: { teamLead: 7 } }), "teamLead"],
		["no hash", () => ({ models: { teamLead: FLASH } }), "hash"],
		["no models", (hash: string) => ({ hash }), "models"],
	])("refuses %s, names it, and writes nothing", async (_case, body, named) => {
		const o = await openHost();
		const refused = await o.post(body((await o.settings()).hash));
		expect(refused.status).toBe(400);
		expect(refused.body.error).toContain(named);
		expect(await o.text()).toBe(FILE);
	});

	it("refuses a body that is no JSON", async () => {
		const o = await openHost();
		expect((await o.post("{")).status).toBe(400);
		expect(await o.text()).toBe(FILE);
	});

	it("refuses a wrong token, and writes nothing", async () => {
		const o = await openHost();
		const hash = (await o.settings()).hash;
		expect((await o.post({ hash, models: { teamLead: FLASH } }, "wrong-token")).status).toBe(401);
		expect(await o.text()).toBe(FILE);
	});

	it("says that the file changed, gives the new values, and writes nothing over it", async () => {
		const o = await openHost();
		const hash = (await o.settings()).hash;
		const edited = FILE.replace("glm-5.4", "glm-6");
		await writeFile(o.file, edited);
		const refused = await o.post({ hash, models: { teamLead: FLASH } });
		expect(refused.status).toBe(409);
		expect(refused.body.error).toBeTruthy();
		expect(refused.body.settings?.models.teamLead.value).toBe("openrouter/z-ai/glm-6");
		expect(await o.text()).toBe(edited);
	});

	it("shows the cause of a bad file, and writes nothing over it", async () => {
		const bad = `${FILE}extra_field: 1\n`;
		const o = await openHost(bad);
		expect((await o.settings()).error).toContain("extra_field");
		const refused = await o.save({ teamLead: FLASH });
		expect(refused.status).toBe(409);
		expect(refused.body.error).toContain("extra_field");
		expect(await o.text()).toBe(bad);
	});
});

describe("POST /api/settings over a file that the edit cannot keep", () => {
	it("answers 409 with the cause, and no 500", async () => {
		const o = await openHost();
		const before = await o.text();
		o.source.save = (_next, _hash, refused) => (refused?.("priority.yaml: the edit would change repo_access"), "refused");
		const reply = await o.save({ teamLead: FLASH });
		expect([reply.status, reply.body.error]).toEqual([409, "priority.yaml: the edit would change repo_access"]);
		expect(await o.text()).toBe(before);
	});
});

describe("the fallbacks of the team leads", () => {
	type Settable = { settings(): Promise<Settings>; post(body: unknown): Promise<{ status: number; body: object }> };
	const post = async (o: Settable, teamLeadFallbacks: unknown) => o.post({ hash: (await o.settings()).hash, models: { teamLead: "openrouter/z-ai/glm-5.4" }, teamLeadFallbacks });

	it("are saved in order, keep the rest of the file, and go again", async () => {
		const o = await openHost();
		expect((await post(o, [FLASH, "openrouter/s/a"])).status).toBe(200);
		expect(o.source.read().config.teamLeadFallbacks).toEqual([FLASH, "openrouter/s/a"]);
		expect(await o.text()).toContain("# cheap");
		expect(await o.settings()).toMatchObject({ teamLeadFallbacks: [FLASH, "openrouter/s/a"], changes: [{ changed: ["teamLeadFallbacks"] }] });
		expect((await o.save({ teamLead: FLASH })).status, "a save of the models keeps the list").toBe(200);
		expect(o.source.read().config.teamLeadFallbacks).toEqual([FLASH, "openrouter/s/a"]);
		expect((await o.post({ hash: (await o.settings()).hash, models: {}, teamLeadFallbacks: [] })).status).toBe(200);
		expect(await o.text()).not.toContain("team_lead_fallbacks");
	});

	it("are refused with the cause when no list holds one, and nothing is written", async () => {
		const o = await openHost();
		expect(await post(o, ["openrouter/s/a", "openrouter/no/such"])).toMatchObject({ status: 400, body: { field: "teamLeadFallbacks", error: expect.stringContaining("openrouter/no/such") } });
		expect((await post(o, "openrouter/s/a")).status).toBe(400);
		expect((await post(o, ["plain"])).status).toBe(400);
		expect(await o.text()).toBe(FILE);
	});
});
