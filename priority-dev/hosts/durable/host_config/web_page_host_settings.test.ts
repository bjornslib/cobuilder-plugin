import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Slice 17, One config file sets the models, and the page edits it: the real web_page_host.ts, with no team lead and with a stub of OpenRouter,
// so no request leaves the machine. It shows that the host gives the config file to the models, to the oversight host, and to the page.

const SCRIPT = join(import.meta.dirname, "..", "engineer_channels", "web_page_host.ts");
const STUB = join(import.meta.dirname, "..", "test_support", "openrouter_stub.ts");
const TOKEN = "settings-host-token";
const MODELS = "models:\n  orchestrator: openrouter/from/the-file\n  team_lead: openrouter/lead/from-the-file\n";

let dir: string;
let child: ChildProcess | undefined;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-settings-"));
});

afterEach(async () => {
	child?.kill("SIGKILL");
	child = undefined;
	await rm(dir, { recursive: true, force: true });
});

async function startHost(config: string) {
	await writeFile(join(dir, "priority.yaml"), config);
	const log = join(dir, "requests.jsonl");
	const env = { ...process.env, OPENROUTER_API_KEY: "placeholder-key", WEB_PAGE_TOKEN: TOKEN, TELEGRAM_BOT_TOKEN: "", OPENROUTER_STUB_LOG: log, OPENROUTER_STUB_CALL: JSON.stringify({ task: "Fix the failing test.", repo: "acme/site" }), PRIORITY_ORCHESTRATOR_MODEL: "openrouter/from/the-variable" };
	const started = spawn(process.execPath, ["--import", STUB, SCRIPT, "--store", join(dir, "store.sqlite"), "--port", "0"], { env, stdio: ["ignore", "pipe", "pipe"] });
	child = started;
	let output = "";
	const url = await new Promise<string>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(`the host served no page: ${output}`)), 20_000);
		const read = (chunk: Buffer) => {
			output += chunk.toString();
			const found = /(http:\/\/127\.0\.0\.1:\d+)\/#token=/.exec(output);
			if (found === null) return;
			clearTimeout(timer);
			resolve(found[1] as string);
		};
		started.stdout?.on("data", read);
		started.stderr?.on("data", read);
		started.once("close", () => reject(new Error(`the host ended: ${output}`)));
	});
	const api = (path: string, body?: unknown) => fetch(`${url}${path}`, { method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
	const requests = async () => (await readFile(log, "utf8").catch(() => "")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as { model: string; messages: { role: string; content: unknown }[] });
	/** The engineer writes, and the model starts a team lead for a repo that the message does not name. It gives the result of that call. */
	const startResult = async () => {
		expect((await api("/api/answer", { text: "Fix the failing test.", requestId: "r1" })).status).toBe(200);
		const deadline = Date.now() + 20_000;
		for (;;) {
			const result = (await requests()).flatMap((request) => request.messages).find((message) => message.role === "tool");
			if (result !== undefined) return JSON.stringify(result.content);
			if (Date.now() > deadline) throw new Error(`no result of start_team_lead: ${output}`);
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
	};
	return { output: () => output, api, requests, startResult };
}

type State = { settings: { hash: string; error?: string; models: Record<string, { value?: string; model: string; source: string; next?: string }> } };

describe("web_page_host.ts with a config file", { timeout: 60_000 }, () => {
	it("runs the orchestrator on the model of the file, shows the file on the page, and saves a change with its log", async () => {
		const host = await startHost(`version: 1\n${MODELS}`);
		expect(host.output()).toContain("orchestrator=openrouter/from/the-file");
		expect(host.output()).toContain("teamLead=openrouter/lead/from-the-file");
		const state = (await (await host.api("/api/state")).json()) as State;
		expect(state.settings.models.teamLead).toMatchObject({ model: "openrouter/lead/from-the-file", source: "config" });
		expect(await host.startResult()).not.toMatch(/gives no entry/);
		expect((await host.requests())[0]?.model).toBe("from/the-file");
		// The orchestrator model passes on the key of this host. A team lead model needs a machine, which this host does not have.
		const { hash } = state.settings;
		const refused = await host.api("/api/settings", { hash, models: { orchestrator: "openrouter/new/orch", teamLead: "openrouter/new/lead" } });
		expect(refused.status).toBe(400);
		const saved = await host.api("/api/settings", { hash, models: { orchestrator: "openrouter/new/orch" } });
		expect(saved.status).toBe(200);
		expect(await readFile(join(dir, "priority.yaml"), "utf8")).toContain("openrouter/new/orch");
		expect((await readFile(join(dir, "store.sqlite.config-changes.jsonl"), "utf8")).trim().split("\n")).toHaveLength(1);
	});

	it("keeps its old orchestrator model after a save, and says so on the page", async () => {
		const host = await startHost(`version: 1\n${MODELS}`);
		const read = async () => ((await (await host.api("/api/state")).json()) as State).settings;
		const before = await read();
		expect(before.models.orchestrator).not.toHaveProperty("next");
		expect((await host.api("/api/settings", { hash: before.hash, models: { orchestrator: "openrouter/new/orch" } })).status).toBe(200);
		expect((await read()).models.orchestrator).toEqual({ value: "openrouter/new/orch", model: "openrouter/from/the-file", source: "config", next: "openrouter/new/orch" });
		await host.startResult();
		expect((await host.requests()).map((request) => request.model)).toEqual(expect.arrayContaining(["from/the-file"]));
		expect((await host.requests()).filter((request) => request.model !== "from/the-file")).toEqual([]);
		// With the value gone from the file, the next start takes the variable.
		expect((await host.api("/api/settings", { hash: (await read()).hash, models: {} })).status).toBe(200);
		expect((await read()).models.orchestrator).toEqual({ model: "openrouter/from/the-file", source: "config", next: "openrouter/from/the-variable" });
	});

	it("gives the config file to the oversight host: a bad file is the cause of a refused start", async () => {
		const host = await startHost(`version: 9\n${MODELS}`);
		expect(host.output()).toContain("orchestrator=openrouter/from/the-variable");
		const result = await host.startResult();
		expect(result).toMatch(/gives no entry/);
		expect(result).toContain("priority.yaml");
	});
});
