import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { modelRef, realModels } from "../conversation_host/orchestrator_model.ts";
import { inspectionArgv } from "../workspace_inspection/workspace_inspection.ts";

// OpenRouter's upstream "Inworld" drops tool call arguments, so each OpenRouter request that goes through Pi asks to skip it.
// These tests read the body of the request that each of the three Pi users really sends.

const MODEL = "openrouter/deepseek/deepseek-v4-pro-0813";
const PI_BIN = fileURLToPath(new URL("../../../node_modules/.bin", import.meta.url));
const ANSWER = `data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`;

const SETTINGS: [string, string | undefined, { ignore: string[] } | undefined][] = [
	["unset", undefined, { ignore: ["Inworld"] }],
	["a list", "Alpha, Beta", { ignore: ["Alpha", "Beta"] }],
	["empty", "", undefined],
];

let dir: string;
let server: Server;
let bodies: { provider?: unknown }[];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "openrouter-routing-"));
	bodies = [];
	server = createServer((request, response) => {
		let text = "";
		request.on("data", (chunk) => (text += chunk));
		request.on("end", () => {
			bodies.push(JSON.parse(text));
			response.writeHead(200, { "content-type": "text/event-stream" }).end(ANSWER);
		});
	});
	const listening = Promise.withResolvers<void>();
	server.listen(0, "127.0.0.1", listening.resolve);
	await listening.promise;
});

afterEach(async () => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	server.closeAllConnections();
	server.close();
	await rm(dir, { recursive: true, force: true });
});

const set = (value: string | undefined) => vi.stubEnv("PRIORITY_OPENROUTER_IGNORE", value);

/** An agent folder of Pi whose OpenRouter is the local server. */
async function agentFolder(): Promise<string> {
	const agentDir = join(dir, "agent");
	await mkdir(agentDir, { recursive: true });
	const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
	await writeFile(join(agentDir, "models.json"), JSON.stringify({ providers: { openrouter: { baseUrl } } }));
	return agentDir;
}

/** Run `argv` with real Pi on the PATH until its first model request, and give the body of that request. */
async function firstRequest(argv: string[], agentDir: string, input?: string) {
	const env = { PATH: `${PI_BIN}${delimiter}${process.env.PATH}`, HOME: dir, PI_CODING_AGENT_DIR: agentDir, PI_OFFLINE: "1", OPENROUTER_API_KEY: "placeholder-key" };
	const child = spawn(argv[0]!, argv.slice(1), { cwd: dir, env, stdio: ["pipe", "ignore", "pipe"] });
	let stderr = "";
	child.stderr.on("data", (chunk) => (stderr += chunk));
	if (input === undefined) child.stdin.end();
	else child.stdin.write(input);
	const closed = Promise.withResolvers<void>();
	child.once("close", () => closed.resolve());
	try {
		await vi.waitFor(() => expect(bodies.length, stderr).toBeGreaterThan(0), { timeout: 20_000, interval: 50 });
	} finally {
		child.kill();
		await closed.promise;
	}
	return bodies[0]!;
}

describe.each(SETTINGS)("with PRIORITY_OPENROUTER_IGNORE %s", (_name, value, routing) => {
	it("routes the orchestrator's request", async () => {
		set(value);
		vi.stubEnv("OPENROUTER_API_KEY", "placeholder-key");
		vi.stubGlobal("fetch", async (_url: unknown, init: { body: string }) => {
			bodies.push(JSON.parse(init.body));
			return new Response(ANSWER, { headers: { "content-type": "text/event-stream" } });
		});
		const ref = modelRef(MODEL);
		const models = realModels([ref]);
		await models.completeSimple(models.getModel(ref.provider, ref.modelId)!, { messages: [{ role: "user", content: "hi", timestamp: 0 }] });
		expect(bodies[0]?.provider).toEqual(routing);
	});

	it("routes the inspector's request", async () => {
		set(value);
		const agentDir = await agentFolder();
		const envFile = join(dir, ".env");
		await writeFile(envFile, "OPENROUTER_API_KEY=placeholder-key\n");
		const launch = { vaultDir: join(dir, "vault"), modelKeyEnv: ["OPENROUTER_API_KEY"], envFile };
		const body = await firstRequest(inspectionArgv("What is here?", MODEL, launch, dir), agentDir);
		expect(body.provider).toEqual(routing);
	});

	// A sandboxed lead finds its extensions in its agent folder, and so does each sub agent of it, which runs in print mode.
	it.each(["the team lead", "a sub agent of the lead"])("routes the request of %s", async (who) => {
		set(value);
		const agentDir = await agentFolder();
		const command = piHarness.leadCommand({ sessionFile: join(dir, "lead.jsonl"), agentDir, model: MODEL, extraArgs: [], sandboxed: true, board: true, rolePrompt: "role" });
		for (const file of command.files) {
			await mkdir(dirname(file.path), { recursive: true });
			await writeFile(file.path, file.text);
		}
		const body = who === "the team lead"
			? await firstRequest(["pi", ...command.args], agentDir, piHarness.taskLine("hi"))
			: await firstRequest(["pi", "-p", "--no-session", "--model", MODEL, "hi"], agentDir);
		expect(body.provider).toEqual(routing);
	});
});

it("replaces the routing of an earlier start of the same lead", () => {
	const files = (value: string) => {
		set(value);
		return piHarness.leadCommand({ sessionFile: "/s/lead.jsonl", agentDir: "/s/lead.agent", model: MODEL, extraArgs: [], sandboxed: true, board: true, rolePrompt: "role" }).files;
	};
	const before = files("Inworld").map((file) => file.path);
	// The agent folder stays over a restart: a start with no list must write over the file of the start before it.
	expect(files("").map((file) => file.path)).toEqual(before);
});
