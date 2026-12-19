import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadHostArgs, loadHostEnvironment, loadSandboxReadOnly, type TelegramHost } from "../test_support/telegram_scenario_modules.ts";
import { REMOTE_HOME } from "./scenario_remote.ts";

// Slice 31, E11: the host argv, the host environment, and the sandbox folders of a scenario run. A telegram host gives the host the Telegram options and
// variables, and nothing else gets them. PRIORITY_HOST_CHECKOUT runs an older host with no repos root. PRIORITY_LEAK_RO binds a folder into each sandbox.
// The variables are read at each call, so each test sets its own.

const TELEGRAM: TelegramHost = { baseUrl: "http://127.0.0.1:50123", userId: 4242, username: "scenario_user" };
const START = { port: 62700, storeFile: "/tmp/scenario-store/store.json", jobsRoot: `${REMOTE_HOME}/scenario-jobs/run-1` };
const LEAK = `${REMOTE_HOME}/leak-folder`;
const VARIABLES = ["PRIORITY_HOST_CHECKOUT", "PRIORITY_LEAK_RO", "TELEGRAM_BOT_TOKEN"] as const;

const saved = VARIABLES.map((name) => [name, process.env[name]] as const);

beforeEach(() => {
	for (const name of VARIABLES) delete process.env[name];
});

afterEach(() => {
	for (const [name, value] of saved) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

describe("hostArgs", () => {
	it("runs web_page_host.ts of this checkout with the repos root, and adds the Telegram options only for a telegram host", async () => {
		const hostArgs = await loadHostArgs();
		const plain = hostArgs(START);
		expect(plain[0]?.endsWith("/hosts/durable/engineer_channels/web_page_host.ts")).toBe(true);
		expect(plain).toContain("--repos-root");
		expect(plain).not.toContain("--telegram-allow");
		expect(hostArgs({ ...START, telegram: TELEGRAM }).join(" ")).toContain("--telegram-allow 4242 --telegram-all-jobs scenario_user");
	});

	it("runs the host of the older checkout that PRIORITY_HOST_CHECKOUT names, with no repos root", async () => {
		process.env.PRIORITY_HOST_CHECKOUT = "/Users/theb/older-checkout";
		const hostArgs = await loadHostArgs();
		const argv = hostArgs(START);
		expect(argv[0]).toBe("/Users/theb/older-checkout/priority-dev/hosts/durable/engineer_channels/web_page_host.ts");
		expect(argv).not.toContain("--repos-root");
	});

	it("binds the folder of PRIORITY_LEAK_RO as a read-only sandbox folder of the host", async () => {
		process.env.PRIORITY_LEAK_RO = LEAK;
		const hostArgs = await loadHostArgs();
		expect(hostArgs(START).join(" ")).toContain(`--sandbox-ro ${LEAK}`);
	});
});

describe("hostEnvironment", () => {
	it("gives the host the scenario bot token and the URL of the fake, with a telegram host", async () => {
		const hostEnvironment = await loadHostEnvironment();
		const env = hostEnvironment({ openrouterKey: "model-key", token: "page-token", telegram: TELEGRAM });
		expect(env).toMatchObject({
			TELEGRAM_BOT_TOKEN: "scenario-bot-token",
			TELEGRAM_API_URL: TELEGRAM.baseUrl,
			OPENROUTER_API_KEY: "model-key",
			WEB_PAGE_TOKEN: "page-token",
		});
	});

	it("gives no Telegram variable without a telegram host, even when the Mac has a real bot token", async () => {
		process.env.TELEGRAM_BOT_TOKEN = "real-bot-token";
		const hostEnvironment = await loadHostEnvironment();
		const env = hostEnvironment({ openrouterKey: "model-key", token: "page-token" });
		expect(env.TELEGRAM_BOT_TOKEN).toBeUndefined();
		expect(env.TELEGRAM_API_URL).toBeUndefined();
	});
});

describe("sandboxReadOnly", () => {
	it("gives the pi-cli folder alone when PRIORITY_LEAK_RO is not set", async () => {
		const sandboxReadOnly = await loadSandboxReadOnly();
		expect(sandboxReadOnly()).toEqual([`${REMOTE_HOME}/pi-cli`]);
	});

	it("adds the folder that PRIORITY_LEAK_RO names, so a job's sandbox can read the simulated leak", async () => {
		process.env.PRIORITY_LEAK_RO = LEAK;
		const sandboxReadOnly = await loadSandboxReadOnly();
		const folders = sandboxReadOnly();
		expect(folders).toHaveLength(2);
		expect(folders).toContain(LEAK);
	});
});
