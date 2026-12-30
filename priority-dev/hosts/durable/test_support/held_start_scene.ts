import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { afterEach, beforeEach, expect } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { WEB_ANSWER_INTRO } from "../engineer_channels/web_channel.ts";
import { TEAM_LEAD_START_KIND } from "../goal_delivery/start_team_lead_tool.ts";
import { type FakeOpen, fakeTeamLeadMachine } from "./fake_team_lead_machine.ts";
import { loadOpenConfigSource } from "./host_config_modules.ts";
import { loadStartOversightHost, toolResultTexts } from "./oversight_modules.ts";
import { messageText, SCRIPTED_MODEL } from "./scripted_model.ts";
import { loadCreateRedactor } from "./secret_sharing_modules.ts";
import { loadCreateRpcTeamLeadRoute } from "./stop_delivery_modules.ts";
import { fakeTelegramApi, textUpdate } from "./telegram_channel_modules.ts";
import { expectSoon, loadServeTelegramJobs, type TelegramJobGateway, type TelegramSetting, userUpdate } from "./telegram_delivery_modules.ts";
import { loadServeWebPage, type WebGateway } from "./web_channel_modules.ts";
import { context, textsOf } from "./transcript_reader.ts";

// Slice 7 of openrig-borrowings: the scene of a held start. The real oversight host, the real R2a route on a fake machine with a vault and a
// repo map, the real web gateway, and the real Telegram gateway over a fake Bot API. No program starts, and no test reaches the network.

const ROOT = "/home/lightning/priority-dev-vision";
const VAULT_DIR = "/home/lightning/vault";
export const GITHUB = "GITHUB_PERSONAL_ACCESS_TOKEN";
export const VALUES: Record<string, string> = {
	API_TOKEN: "tok-live-9f3a77c1d2",
	DB_PASSWORD: "db-pass-5d8e41ab07",
	EXTRA_KEY: "extra-key-771d0c2e9a",
	[GITHUB]: "github_pat_11AAAA0fakefakefake",
};
export const MAP = "version: 1\nrepo_access:\n  Acme/Site: [API_TOKEN, DB_PASSWORD]\n";
const SANDBOX = { readOnly: ["/home/lightning/.nvm"], nvmDir: "/home/lightning/.nvm", agentTemplateDir: `${ROOT}/team-lead-agent` };
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: `${ROOT}/.env`, piPath: `${ROOT}/pi`, piArgs: [], sandbox: SANDBOX };
const WEB_TOKEN = "grant-web-token-77aa";
export const ENGINEER = 4242;
export const USERNAME = "theengineer";

// A real wait: a test that shows that nothing starts has no event to wait for, and the host runs on the real clock.
export const settle = (ms = 300): Promise<void> => {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, ms);
	return promise;
};

export type StartArgs = { task: string; name?: string; repo?: string };

/** A grant item as `GET /api/state` gives it. */
export type GrantItem = {
	kind?: string;
	childId?: string;
	level: string;
	actionHash: string;
	number: number;
	time: number;
	text: string;
	reason: string;
	grant: { task: string; secrets: { name: string; namedBefore: boolean }[]; repo: string | null };
};

/** The code of a grant item on Telegram. */
export const codeOf = (item: Pick<GrantItem, "number" | "actionHash">) => `${item.number}-${item.actionHash.slice(0, 8)}`;

export const failureOf = (result: string) => result.split("\n").find((line) => line.startsWith("failure: ")) ?? "";

/**
 * The fake that records each team lead process. The test file imports it from the probes and passes it in, because no source outside a test
 * imports from there (`no_probe_imports.test.ts`).
 */
export type FakeProcesses = {
	fakeOpenProcess: FakeOpen;
	opened: { calls: { options: { argv?: readonly string[] }; process: { written: string[] } }[] };
	resetOpened(): void;
};

let opened: FakeProcesses["opened"] = { calls: [] };

/** The number of team lead processes that started. */
export const processes = () => opened.calls.length;

/** The secret names of the launch of one team lead process: they stand before the model key names in its argv. */
export function launchNames(at: number): string[] {
	const argv = opened.calls[at]?.options.argv ?? [];
	const keys = argv.indexOf("OPENROUTER_API_KEY");
	const count = Number(argv[argv.indexOf("narrowed-launch") + 4]);
	return argv.slice(keys - count, keys).sort();
}

/** The text of each prompt line that the host wrote to the stdin of one team lead. */
export const written = (at: number): string =>
	(opened.calls[at]?.process.written ?? [])
		.join("")
		.split("\n")
		.filter(Boolean)
		.map((line) => (JSON.parse(line) as { message: string }).message)
		.join("\n");

/** Register the store, the config file, and the cleanup of one test file, and give the host of a test. */
export function heldStartScene(fake: FakeProcesses) {
	opened = fake.opened;
	let dir: string;
	let git: string[][] = [];
	const closers: (() => Promise<unknown>)[] = [];

	beforeEach(async () => {
		fake.resetOpened();
		git = [];
		dir = await mkdtemp(join(tmpdir(), "held-start-"));
		await writeFile(join(dir, "priority.yaml"), MAP);
	});

	afterEach(async () => {
		for (const close of closers.splice(0).reverse()) await close();
		await rm(dir, { recursive: true, force: true });
	});

	function machine() {
		const ok = (stdout = "") => ({ exitCode: 0, stdout, stderr: "" });
		return fakeTeamLeadMachine("/work/box", {}, fake.fakeOpenProcess, false, {
			run: async (argv) => {
				if (argv[0] === "ls") return ok(`${Object.keys(VALUES).join("\n")}\n`);
				if (argv[0] === "cat") {
					if (!argv[1]!.startsWith(`${VAULT_DIR}/`)) return undefined;
					const value = VALUES[argv[1]!.slice(VAULT_DIR.length + 1)];
					return value === undefined ? { exitCode: 1, stdout: "", stderr: "no file" } : ok(`${value}\n`);
				}
				if (argv[0] === "test") return { exitCode: 1, stdout: "", stderr: "" };
				git.push([...argv]);
				return ok(argv.includes("symbolic-ref") ? "main\n" : "");
			},
			makeFolder: async () => {},
		});
	}

	/** Open the host. With `telegram`, the Telegram gateway runs in front of it, and the host notifier hands it each new item. */
	async function open(o: { telegram?: { setting?: TelegramSetting } } = {}) {
		const storeFile = join(dir, "store.sqlite");
		const configFile = join(dir, "priority.yaml");
		const turns = new Map<number, StartArgs[]>();
		let turnCount = 0;
		/** What the next `route.start` does: fail with `reason`, never end with `hang`, or wait for `gate`. `calls` counts the starts that the route got. */
		const route = { reason: undefined as string | undefined, hang: false, gate: undefined as Promise<void> | undefined, calls: 0 };
		const telegram = fakeTelegramApi();
		let updateId = 9000;
		let admitted = 0;

		async function boot() {
			const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
			const models = createModels();
			models.setProvider(faux.provider);
			let pending: StartArgs[] = [];
			const router: FauxResponseFactory = async ({ messages }) => {
				const last = [...messages].reverse().find((message) => message.role !== "system");
				const trigger = last?.role === "user" ? /TRIGGER#(\d+)/.exec(messageText(last)) : null;
				if (trigger !== null) pending = [...(turns.get(Number(trigger[1])) ?? [])];
				else if (last?.role !== "toolResult") return fauxAssistantMessage(fauxText("Noted"));
				const args = pending.shift();
				return args === undefined ? fauxAssistantMessage(fauxText("Done")) : fauxAssistantMessage(fauxToolCall("start_team_lead", args), { stopReason: "toolUse" });
			};
			faux.setResponses(Array.from({ length: 80 }, () => router));
			const box = machine();
			const real = (await loadCreateRpcTeamLeadRoute())({
				machine: box,
				sessionDir: "/tmp/priority-dev/sessions",
				jobsRoot: `${ROOT}/jobs`,
				launch: LAUNCH,
				repos: { reposRoot: `${ROOT}/repos` },
			} as unknown as Parameters<Awaited<ReturnType<typeof loadCreateRpcTeamLeadRoute>>>[0]);
			const start = real.start.bind(real);
			real.start = (task, options) => {
				route.calls += 1;
				if (route.hang) return Promise.withResolvers<never>().promise;
				if (route.reason !== undefined) return Promise.reject(new Error(route.reason));
				return route.gate === undefined ? start(task, options) : route.gate.then(() => start(task, options));
			};
			let gateway: TelegramJobGateway | undefined;
			const host = await (await loadStartOversightHost())({
				storeFile,
				model: SCRIPTED_MODEL,
				models,
				route: real,
				ports: box.ports,
				notifier: { send: async (item) => void (await gateway?.notifier?.send(item)) },
				secrets: { vaultDir: VAULT_DIR, redactor: (await loadCreateRedactor())({ env: {}, keyNames: [] }), launch: LAUNCH },
				configFile,
			} as Parameters<Awaited<ReturnType<typeof loadStartOversightHost>>>[0]);
			// The Settings tab of the page reads and saves the same config file. No model is checked here.
			const source = (await loadOpenConfigSource())({ file: configFile, changesFile: `${storeFile}.config-changes.jsonl`, now: Date.now });
			const fallback = { model: SCRIPTED_MODEL, source: "default" };
			const settings = { source, check: async () => null, fallback: { orchestrator: fallback, teamLead: fallback } };
			const web: WebGateway = await (await loadServeWebPage())({ host, storeFile, token: WEB_TOKEN, port: 0, settings } as Parameters<Awaited<ReturnType<typeof loadServeWebPage>>>[0]);
			if (o.telegram !== undefined) {
				gateway = await (await loadServeTelegramJobs())({ host, api: telegram.api, allow: new Set([ENGINEER]), log: () => {}, storeFile, ...(o.telegram.setting === undefined ? {} : { setting: o.telegram.setting }) });
			}
			let closed = false;
			const close = async () => {
				if (closed) return;
				closed = true;
				await gateway?.close();
				await web.close();
				await host.harness.close(context);
			};
			closers.push(close);
			return { host, web, close };
		}

		let current = await boot();

		const call = async (path: string, init: RequestInit = {}) => {
			const response = await fetch(new URL(path, current.web.url), { ...init, headers: { authorization: `Bearer ${WEB_TOKEN}`, "content-type": "application/json" } });
			return response.json() as Promise<Record<string, unknown>>;
		};
		const results = () => toolResultTexts(current.host.harness, current.host.orchestratorId);
		const trigger = (calls: StartArgs[]) => {
			turns.set(++turnCount, calls);
			return `TRIGGER#${turnCount}`;
		};
		/** The results of `calls`, once the orchestrator has all of them. */
		const resultsAfter = async (before: number, calls: StartArgs[]) => {
			const all = await expectSoon(results, (texts) => texts.length >= before + calls.length, `the orchestrator got ${calls.length} result(s) of start_team_lead`);
			return all.slice(before);
		};

		return {
			route,
			telegram,
			/** The store of the host, for a reader of its documents. */
			storeFile,
			get host() {
				return current.host;
			},
			/** The git commands of the repo jobs. */
			// The mirror clones only: a job clones its mirror after that.
			cloned: () => git.filter((argv) => argv.includes("clone")).map((argv) => argv.at(-2)!.toLowerCase()).filter((source) => source.startsWith("https://")),
			writeConfig: (text: string) => writeFile(configFile, text),
			configText: () => readFile(configFile, "utf8"),
			/** Put a folder where the config file was, so no read of it can work. */
			async breakConfig() {
				await rm(configFile, { force: true });
				await mkdir(configFile);
			},
			/** `POST /api/settings` with the hash that the page reads now, and the fields of `body`. */
			async saveSettings(body: object) {
				const { settings } = (await call("/api/state")) as { settings: { hash: string } };
				const headers = { authorization: `Bearer ${WEB_TOKEN}`, "content-type": "application/json" };
				const response = await fetch(new URL("/api/settings", current.web.url), { method: "POST", headers, body: JSON.stringify({ hash: settings.hash, ...body }) });
				return { status: response.status, body: (await response.json()) as { error?: string; settings?: { repos: string[] } } };
			},
			/** Close the host and open it again on the same store. */
			async reopen() {
				await current.close();
				current = await boot();
			},
			/** The engineer writes on the web page, and the orchestrator then makes `calls`. Gives their results. */
			async say(words: string, ...calls: StartArgs[]): Promise<string[]> {
				const before = (await results()).length;
				// The trigger follows the words, so the words open the input, as he typed them.
				const text = calls.length === 0 ? words : `${words} ${trigger(calls)}`;
				await admitHostInput(current.host.harness, current.host.orchestratorId, `${WEB_ANSWER_INTRO}: ${text}`, `web:${++admitted}`, ENGINEER_ENTRY);
				return resultsAfter(before, calls);
			},
			/** The engineer writes on the web page about one team lead. The orchestrator answers it, and that answer is a message about the job. */
			sayAbout: (childId: string, words: string) => admitHostInput(current.host.harness, current.host.orchestratorId, `${WEB_ANSWER_INTRO} about team lead ${childId}: ${words}`, `web:${++admitted}`, ENGINEER_ENTRY),
			/** `POST /api/answer`, as the page sends an answer on an item. */
			answer: async (body: object) => void (await call("/api/answer", { method: "POST", body: JSON.stringify(body) })),
			/** A host input that is not the engineer's. */
			note: (words: string) => admitHostInput(current.host.harness, current.host.orchestratorId, words, `host:${++admitted}`),
			/** The engineer writes on Telegram in `chat`, and the orchestrator then makes `calls`. */
			async sayOnTelegram(words: string, chat: number, ...calls: StartArgs[]): Promise<string[]> {
				const before = (await results()).length;
				telegram.push(userUpdate(++updateId, ENGINEER, USERNAME, calls.length === 0 ? words : `${words} ${trigger(calls)}`, chat));
				// With no call there is no result to wait for, so wait for the input: the gateway has then learned the chat.
				if (calls.length === 0) await expectSoon(this.userInputs, (inputs) => inputs.some((input) => input.includes(words)), "the Telegram input arrived");
				return resultsAfter(before, calls);
			},
			/** Push one Telegram message, with the fields of `extra` on it, and wait until the gateway confirmed it. */
			async telegramMessage(text: string, extra: object = {}, sender: number = ENGINEER, chat: number = ENGINEER) {
				const update = textUpdate(++updateId, sender, text, chat);
				telegram.push({ ...update, message: { ...update.message!, ...extra } });
				const next = updateId + 1;
				await expectSoon(async () => telegram.polls, (polls) => polls.some((poll) => poll.offset === next), "the gateway confirmed the update");
			},
			/** The open grant items of `GET /api/state`. */
			async grants(): Promise<GrantItem[]> {
				const state = (await call("/api/state")) as unknown as { attention: GrantItem[] };
				return state.attention.filter((item) => item.kind === "grant");
			},
			/** The one open grant item. */
			async grant(): Promise<GrantItem> {
				const items = await this.grants();
				expect(items, "one open grant item").toHaveLength(1);
				return items[0]!;
			},
			/** The press on the page: `POST /api/item`. */
			press: async (actionHash: string, decision: "allow" | "deny") => (await call("/api/item", { method: "POST", body: JSON.stringify({ actionHash, decision }) })).outcome as string,
			/** A press that does not go over HTTP, for a start that never ends. */
			pressInHost: (actionHash: string) => pressItem(current.host, actionHash, "allow"),
			userInputs: () => textsOf(current.host.harness, current.host.orchestratorId, "user"),
			/** The number of stored start documents. */
			async startDocuments(): Promise<number> {
				const page = await current.host.storage.scanDocuments({ scope: { kind: "session" }, at: "current", kind: TEAM_LEAD_START_KIND }, 100, undefined, context);
				return page.items.length;
			},
		};
	}

	return { open };
}
