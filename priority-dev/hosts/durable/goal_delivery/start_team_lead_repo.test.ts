import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { WEB_ANSWER_INTRO } from "../engineer_channels/web_channel.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadStartOversightHost, toolResultTexts } from "../test_support/oversight_modules.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor } from "../test_support/secret_sharing_modules.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { fakeTelegramApi, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, loadServeTelegramJobs, type TelegramJobGateway } from "../test_support/telegram_delivery_modules.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 34, A GitHub link of a mapped repo is enough (ADR-0066). The real host and the real R2a route on a fake machine: the team lead gets the
// clone, the GitHub token, and the mapped secrets, and no secret value reaches a task, a result, or the store. No program starts.

const SCENE = { timeout: 40_000 };
const ROOT = "/home/lightning/priority-dev-vision";
const VAULT_DIR = "/home/lightning/vault";
const GITHUB = "GITHUB_PERSONAL_ACCESS_TOKEN";
const VALUES: Record<string, string> = { API_TOKEN: "tok-live-9f3a77c1d2", DB_PASSWORD: "db-pass-5d8e41ab07", [GITHUB]: "github_pat_11AAAA0fakefakefake" };
const SANDBOX = { readOnly: ["/home/lightning/.nvm"], nvmDir: "/home/lightning/.nvm", agentTemplateDir: `${ROOT}/team-lead-agent` };
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: `${ROOT}/.env`, piPath: `${ROOT}/pi`, piArgs: [], sandbox: SANDBOX };
const MAPPED = ["API_TOKEN", "DB_PASSWORD"];
const MAP = `version: 1\nrepo_access:\n  Acme/Site: [API_TOKEN, DB_PASSWORD]\n  acme/tool: []\n`;
const LINK = "https://github.com/acme/site";
const TASK = "Fix the failing test.";
const ENGINEER = 4242;

type Args = { task: string; name?: string; repo?: string };

let dir: string;
let storeFile: string;
let configFile: string;
let git: string[][];
const closers: (() => Promise<unknown>)[] = [];

beforeEach(async () => {
	resetOpened();
	git = [];
	dir = await mkdtemp(join(tmpdir(), "start-team-lead-repo-"));
	storeFile = join(dir, "store.sqlite");
	configFile = join(dir, "priority.yaml");
	await writeFile(configFile, MAP);
});

afterEach(async () => {
	for (const close of closers.splice(0).reverse()) await close();
	await rm(dir, { recursive: true, force: true });
});

/** The machine of the team lead: the vault, the git commands of a repo job, and the check for a mirror. */
function machine() {
	const ok = (stdout = "") => ({ exitCode: 0, stdout, stderr: "" });
	return fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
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

/** A host with the map. For each message that holds TRIGGER, the model makes the calls of the next entry of `turns`, one after the other. */
async function open(...turns: Args[][]) {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	let pending: Args[] = [];
	const router: FauxResponseFactory = async ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		if (last?.role === "user" && messageText(last).includes("TRIGGER")) pending = [...(turns.shift() ?? [])];
		else if (last?.role !== "toolResult") return fauxAssistantMessage(fauxText("Noted"));
		const args = pending.shift();
		return args === undefined ? fauxAssistantMessage(fauxText("Done")) : fauxAssistantMessage(fauxToolCall("start_team_lead", args), { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 60 }, () => router));
	const box = machine();
	const route = (await loadCreateRpcTeamLeadRoute())({
		machine: box,
		sessionDir: "/tmp/priority-dev/sessions",
		jobsRoot: `${ROOT}/jobs`,
		launch: LAUNCH,
		repos: { reposRoot: `${ROOT}/repos` },
	} as unknown as Parameters<Awaited<ReturnType<typeof loadCreateRpcTeamLeadRoute>>>[0]);
	const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
	const host = await (await loadStartOversightHost())({
		storeFile,
		model: SCRIPTED_MODEL,
		models,
		route,
		ports: box.ports,
		notifier: (await fakeNotifier(storeFile)).notifier,
		secrets: { vaultDir: VAULT_DIR, redactor, launch: LAUNCH },
		configFile,
	} as Parameters<Awaited<ReturnType<typeof loadStartOversightHost>>>[0]);
	closers.push(() => host.harness.close(context));
	let sent = 0;
	return {
		host,
		/** The engineer writes on the web page. */
		say: (words: string) => admitHostInput(host.harness, host.orchestratorId, `${WEB_ANSWER_INTRO}: TRIGGER ${words}`, `web:${++sent}`, ENGINEER_ENTRY),
		results: (count: number) =>
			expectSoon(
				() => toolResultTexts(host.harness, host.orchestratorId),
				(texts) => texts.length >= count,
				`the orchestrator got ${count} result(s) of start_team_lead`,
			),
	};
}

/** The secret names of the launch of one team lead process: they stand before the model key names in its argv. */
function launchNames(at: number): string[] {
	const argv = opened.calls[at]?.options.argv ?? [];
	const keys = argv.indexOf("OPENROUTER_API_KEY");
	const count = Number(argv[argv.indexOf("narrowed-launch") + 4]);
	return argv.slice(keys - count, keys).sort();
}

/** The text of each prompt line that the host wrote to the stdin of one team lead. */
const written = (at: number): string => (opened.calls[at]?.process.written ?? []).join("").split("\n").filter(Boolean).map((line) => (JSON.parse(line) as { message: string }).message).join("\n");

/** The GitHub address of each mirror clone. A job clones its mirror after that, and that clone is not counted. */
const cloned = () => git.filter((argv) => argv.includes("clone")).map((argv) => argv.at(-2)!.toLowerCase()).filter((source) => source.startsWith("https://"));
const accessLines = (result: string) => result.split("\n").filter((line) => line.startsWith("access:"));
const failureOf = (result: string) => result.split("\n").find((line) => line.startsWith("failure: ")) ?? "";
const linesNaming = (text: string, name: string) => text.split("\n").filter((line) => line.includes(name));

function expectNothingStarted(result: string): void {
	expect(result).toContain("started: none");
	expect(opened.calls).toHaveLength(0);
	expect(git).toEqual([]);
}

async function expectNoValue(texts: string[]): Promise<void> {
	const store = (await Promise.all((await readdir(dir)).map((name) => readFile(join(dir, name), "latin1")))).join("\n");
	for (const value of Object.values(VALUES)) for (const text of [...texts, store]) expect(text).not.toContain(value);
}

describe("a link of a mapped repo starts a team lead with its access", SCENE, () => {
	it.each([`${LINK}`, "acme/site", "https://github.com/ACME/Site/tree/main", "git@github.com:acme/site.git", "github.com/acme/site", "www.github.com/acme/site", "https://www.github.com/acme/site", `${LINK}/pull/12`, `${LINK}/blob/main/a.ts`, `${LINK}/issues/3`, `${LINK}#readme`, `${LINK}?tab=readme`, `${LINK}/`])("clones the repo and gives the token and the mapped secrets for repo %s", async (repo) => {
		const o = await open([{ task: TASK, repo }]);
		await o.say(`fix ${repo} please.`);
		const [result] = await o.results(1);
		expect(result).toContain("started: team-lead-");
		expect(cloned()).toEqual(["https://github.com/acme/site.git"]);
		expect(launchNames(0)).toEqual([...MAPPED, GITHUB].sort());
		expect(written(0)).toContain(TASK);
		expect(written(0).toLowerCase()).toContain("repo:acme/site");
	});

	it("names the repo and the variable names in the result and in one line to the team lead, and no value", async () => {
		const o = await open([{ task: TASK, repo: LINK }]);
		await o.say(`fix ${LINK} please.`);
		const [result] = await o.results(1);
		const access = accessLines(result!);
		expect(access).toHaveLength(1);
		for (const word of ["acme/site", ...MAPPED, GITHUB]) expect(access[0]).toContain(word);
		const lines = linesNaming(written(0), "API_TOKEN");
		expect(lines, "one host line names the variables").toHaveLength(1);
		for (const name of [...MAPPED, GITHUB]) expect(linesNaming(written(0), name)).toEqual(lines);
		await expectNoValue([result!, written(0), opened.calls[0]!.options.argv.join("\n")]);
	});

	it("gives the mapped secrets for a task that holds the repo word, with no `repo`", async () => {
		const o = await open([{ task: `${TASK} repo:acme/site` }]);
		await o.say(`fix ${LINK} please.`);
		expect((await o.results(1))[0]).toContain("started: team-lead-");
		expect(launchNames(0)).toEqual([...MAPPED, GITHUB].sort());
	});

	it("gives only the token for a repo with an empty list", async () => {
		const o = await open([{ task: TASK, repo: "acme/tool" }]);
		await o.say("fix https://github.com/acme/tool please.");
		expect((await o.results(1))[0]).toContain("started: team-lead-");
		expect(launchNames(0)).toEqual([GITHUB]);
	});

	it("gives the secrets to each team lead of that repo in the turn", async () => {
		const o = await open([{ task: "Fix part one.", repo: LINK }, { task: "Fix part two.", repo: LINK }]);
		await o.say(`fix both parts of ${LINK}.`);
		await o.results(2);
		expect([launchNames(0), launchNames(1)]).toEqual([[...MAPPED, GITHUB].sort(), [...MAPPED, GITHUB].sort()]);
	});

	it("starts one team lead for each repo, when two calls differ only in `repo`", async () => {
		const o = await open([{ task: TASK, repo: "acme/site" }, { task: TASK, repo: "acme/tool" }]);
		await o.say("fix acme/site and acme/tool.");
		await o.results(2);
		expect(cloned()).toEqual(["https://github.com/acme/site.git", "https://github.com/acme/tool.git"]);
		expect(launchNames(1)).toEqual([GITHUB]);
	});

	it("gives a link of a typed Telegram message, and nothing for a forwarded or bot message with it", async () => {
		const call = { task: TASK, repo: LINK };
		const o = await open([call], [call], [call]);
		const api = fakeTelegramApi();
		const gateway: TelegramJobGateway = await (await loadServeTelegramJobs())({ host: o.host, api: api.api, allow: new Set([ENGINEER]), log: () => {}, storeFile });
		closers.push(() => gateway.close());
		let id = 7000;
		for (const extra of [{ forward_origin: { type: "user" } }, { via_bot: { id: 9 } }]) {
			const update = textUpdate(++id, ENGINEER, `TRIGGER fix ${LINK}`);
			api.push({ ...update, message: { ...update.message!, ...extra } });
			const all = await o.results(id - 7000);
			expectNothingStarted(all[id - 7001]!);
		}
		api.push(textUpdate(++id, ENGINEER, `TRIGGER fix ${LINK}`));
		expect((await o.results(3))[2]).toContain("started: team-lead-");
		expect(launchNames(0)).toEqual([...MAPPED, GITHUB].sort());
	});
});

describe("a start with a repo that is not given is refused", SCENE, () => {
	it.each(["fix the site.", "fix acme/site-two.", "fix x-acme/site."])("gives nothing for the message %j", async (words) => {
		const o = await open([{ task: TASK, repo: LINK }]);
		await o.say(words);
		const [result] = await o.results(1);
		expectNothingStarted(result!);
		// The refusal names the repo and the two ways: name it in the message, or add it to the file.
		expect(failureOf(result!)).toContain("acme/site");
		expect(failureOf(result!)).toMatch(/message/i);
		expect(failureOf(result!)).toMatch(/file|repo_access|priority\.yaml/i);
	});

	it("gives nothing for a link that only a tool result of the turn holds", async () => {
		const o = await open([{ task: `Read the notes of ${LINK}.` }, { task: TASK, repo: LINK }]);
		await o.say("read the notes.");
		const [first, second] = await o.results(2);
		expect(first).toContain(LINK);
		expect(second).toContain("started: none");
		expect(cloned()).toEqual([]);
		expect(opened.calls).toHaveLength(1);
		expect(written(0)).not.toContain("API_TOKEN");
		expect(written(0)).not.toContain(GITHUB);
		expect(accessLines(first!)).toEqual([]);
	});

	it("refuses a `repo` that conflicts with the repo word of the task, also when the message names both", async () => {
		const o = await open([{ task: `${TASK} repo:acme/tool`, repo: LINK }]);
		await o.say("fix acme/site and acme/tool.");
		const [result] = await o.results(1);
		expectNothingStarted(result!);
		expect(failureOf(result!)).toContain("acme/tool");
	});

	it("takes a `repo` and a repo word that differ only in letter case", async () => {
		const o = await open([{ task: `${TASK} repo:Acme/SITE`, repo: LINK }]);
		await o.say("fix acme/site.");
		expect((await o.results(1))[0]).toContain("started: team-lead-");
		expect(launchNames(0)).toEqual([...MAPPED, GITHUB].sort());
	});

	it.each(["https://gitlab.com/acme/site", "not a repo"])("refuses the `repo` %j, which is no GitHub repo", async (repo) => {
		const o = await open([{ task: TASK, repo }]);
		await o.say(`fix acme/site at ${repo}`);
		expectNothingStarted((await o.results(1))[0]!);
	});
});

describe("the file is read at each start", SCENE, () => {
	it("gives nothing from a bad file, and says the cause", async () => {
		await writeFile(configFile, `${MAP}repo_acces: {}\n`);
		const o = await open([{ task: TASK, repo: LINK }]);
		await o.say(`fix ${LINK}`);
		const [result] = await o.results(1);
		expectNothingStarted(result!);
		expect(failureOf(result!)).toContain("repo_acces");
	});

	it("applies a changed file at the next start", async () => {
		const call = (task: string) => [{ task, repo: LINK }];
		const o = await open(call("Fix one."), call("Fix two."), call("Fix three."));
		await o.say(`fix ${LINK}`);
		await o.results(1);
		await writeFile(configFile, "version: 1\nrepo_access:\n  acme/site: [DB_PASSWORD]\n");
		await o.say(`fix ${LINK}`);
		await o.results(2);
		await writeFile(configFile, "version: 1\nrepo_access: {}\n");
		await o.say(`fix ${LINK}`);
		const all = await o.results(3);
		expect(launchNames(0)).toEqual([...MAPPED, GITHUB].sort());
		expect(launchNames(1)).toEqual(["DB_PASSWORD", GITHUB].sort());
		expect(all[2]).toContain("started: none");
		expect(opened.calls).toHaveLength(2);
	});

	it("keeps the repo and secret words for a repo with no entry", async () => {
		const o = await open([{ task: "Fix it in repo:acme/other with secret:API_TOKEN." }]);
		await o.say("fix repo:acme/other with secret:API_TOKEN.");
		expect((await o.results(1))[0]).toContain("started: team-lead-");
		expect(launchNames(0)).toEqual(["API_TOKEN", GITHUB].sort());
	});
});
