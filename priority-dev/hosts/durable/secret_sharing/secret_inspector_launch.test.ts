import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { INSPECTION_ANSWER } from "../test_support/inspection_modules.ts";
import { expectSoon } from "../test_support/telegram_delivery_modules.ts";
import { loadCreateRedactor, OTHER_NAME, type OpenedSecretHost, openSecretHost, type SecretHostOptions, TOKEN, TOKEN_NAME, VAULT_DIR } from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name: inspect_workspace starts its inspector through the same narrowed launch as a team lead, when the host has a launch setting.
// The inspector argv is `bash -c <script> ...` with the model key variables and the real pi path: no vault name, no value, and no plain `pi -p`.
// The fake machine answers a `bash -c` command with the reply of the inspector. The tests run offline.

const SCENE = { timeout: 40_000 };
const ENV_FILE = "/home/lightning/priority-dev-vision/.env";
const PI_PATH = "/home/lightning/priority-dev-vision/pi-cli/node_modules/.bin/pi";
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY", "OLLAMA_API_KEY"], envFile: ENV_FILE, piPath: PI_PATH };
const MODEL_KEY = "or-v1-4c9be07a55d1e8";
const OLLAMA_KEY = "ol-v1-90bb41cd77e0a3";
const ENV_TEXT = `OPENROUTER_API_KEY=${MODEL_KEY}\nOLLAMA_API_KEY=${OLLAMA_KEY}\n`;
const QUESTION = "Which header does the deploy set?";

let dir: string;
const hosts: OpenedSecretHost[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "secret-inspector-"));
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

/** A host that inspects at its first stop, and answers the inspection with `INSPECTION_ANSWER`. */
async function inspect(o: Pick<SecretHostOptions, "launch" | "envText">) {
	const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
	const host = await openSecretHost({
		storeFile: join(dir, "store.sqlite"),
		redactor,
		...o,
		onStop: (stop, index) => (index === 0 ? { name: "inspect_workspace", args: { childId: stop.childId, question: QUESTION } } : "Noted."),
	});
	hosts.push(host);
	await host.webGoal("Make the reader tests pass.");
	await expectSoon(
		async () => host.fake.started,
		(started) => started.length >= 1,
		"the goal started the team lead",
	);
	await host.fake.stop("m4");
	const results = await expectSoon(
		() => host.toolResults(),
		(found) => found.length >= 2,
		"the orchestrator got the inspection",
	);
	const calls = host.portCalls.slice(host.startCalls).filter((call) => call.argv.some((arg) => arg.includes(QUESTION)));
	return { host, result: results[1] as string, calls };
}

describe("inspect_workspace with a launch setting", SCENE, () => {
	it("runs the inspector as bash -c with the real pi path, the inspector flags, and the question", async () => {
		const { result, calls } = await inspect({ launch: LAUNCH, envText: ENV_TEXT });
		expect(result).toContain(INSPECTION_ANSWER);
		expect(calls).toHaveLength(1);
		const argv = calls[0]?.argv ?? [];
		expect(argv.slice(0, 2)).toEqual(["bash", "-c"]);
		expect(argv).toContain(PI_PATH);
		for (const flag of ["-p", "--no-session", "--no-mcp", "--no-extensions", "--no-skills", "--tools", "read,grep,find,ls", "--model"]) expect(argv).toContain(flag);
	});

	it("names the model key variables and no vault secret in the argv", async () => {
		const { calls } = await inspect({ launch: LAUNCH, envText: ENV_TEXT });
		const argv = calls[0]?.argv ?? [];
		for (const name of LAUNCH.modelKeyEnv) expect(argv).toContain(name);
		for (const name of [TOKEN_NAME, OTHER_NAME]) expect(argv).not.toContain(name);
		expect(argv.join("\n")).not.toContain(`secret:`);
	});

	it("puts no vault value and no .env value in the argv", async () => {
		const { calls } = await inspect({ launch: LAUNCH, envText: ENV_TEXT });
		const text = (calls[0]?.argv ?? []).join("\n");
		for (const value of [TOKEN, MODEL_KEY, OLLAMA_KEY]) expect(text).not.toContain(value);
	});

	it("runs no plain pi command for the inspector", async () => {
		const { host } = await inspect({ launch: LAUNCH, envText: ENV_TEXT });
		expect(host.portCalls.filter((call) => call.argv[0] === "pi")).toEqual([]);
	});
});
describe("inspect_workspace with no launch setting", SCENE, () => {

	it("still runs the folder-scoped pi -p inspector", async () => {
		const { host, result } = await inspect({});
		expect(result).toContain(INSPECTION_ANSWER);
		const argv = host.portCalls.find((call) => call.argv.some((arg) => arg.includes(QUESTION)))?.argv ?? [];
		expect(argv.slice(0, 4)).toEqual(["bash", "-c", 'cd "$1" && shift && exec "$@"', "inspect"]);
		expect(argv).toContain("pi");
		expect(argv.join("\n")).toContain(QUESTION);
	});
});
