import { chmod, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { fakeTeamLeadMachine, modelTable, openRouterList, readsOpenRouter, standInTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { openSandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { scriptedHarness } from "../test_support/scripted_harness.ts";
import { createRpcTeamLeadRoute } from "./rpc_team_lead_route.ts";
import type { TeamLeadRecord } from "./team_lead_route.ts";

// openrig-borrowings slice 12: before a restart, the host looks for the exact id of the model in the model list of the coding harness.
// A model that the list does not hold starts nothing, and the error says why.

const MODEL = "openrouter/deepseek/deepseek-v4-pro";

beforeEach(() => {
	resetOpened();
});

/** A stored team lead with `model`, as an earlier host run saved it. */
const record = (model: string, childId = "team-lead-1") => ({ childId, task: "Fix the reader", sessionFile: `/tmp/priority-dev/sessions/${childId}.jsonl`, secrets: [], writable: [], startedAt: 1, model }) as TeamLeadRecord;

type ListRun = { exitCode: number; stdout: string; stderr: string };

const HARNESSES: Record<string, { adapter: CodingHarnessAdapter; list: (models: string[]) => string }> = {
	pi: { adapter: piHarness, list: modelTable },
	scripted: { adapter: scriptedHarness, list: (models) => models.map((model) => `M|${model}\n`).join("") },
};

describe.each(Object.entries(HARNESSES))("the model check of a restart with the %s coding harness", (_name, { adapter, list }) => {
	/** A route that adopted one stored team lead of `MODEL`. `answer` is what the model list command of the machine gives now. */
	async function adopted(answer: () => Promise<ListRun>) {
		const lists: string[][] = [];
		const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
			run: async (argv) => {
				// The second list of OpenRouter holds no model here.
				if (argv[0] === "cat" || readsOpenRouter(argv)) return undefined;
				lists.push(argv);
				return answer();
			},
		});
		const route = createRpcTeamLeadRoute({ machine, codingHarness: adapter, model: "openrouter/host/model", sessionDir: "/tmp/priority-dev/sessions" });
		await route.adopt!(record(MODEL));
		return { route, lists };
	}
	const listOf = (models: string[]) => async () => ({ exitCode: 0, stdout: list(models), stderr: "" });
	const refusal = (promise: Promise<unknown>) => promise.then(() => "started", (error: Error) => error.message);

	it("asks the model list of the harness, then starts a lead whose model it holds", async () => {
		const { route, lists } = await adopted(listOf(["nvidia/other", MODEL]));
		expect(adapter.modelListArgs).toBeTypeOf("function");
		await route.restart("team-lead-1");
		expect(lists).toEqual([[adapter.program, ...adapter.modelListArgs()]]);
		expect(opened.calls).toHaveLength(1);
		expect(opened.calls[0]?.options.argv.join(" ")).toContain("deepseek/deepseek-v4-pro");
	});

	it.each([
		["holds only other models", ["openrouter/z-ai/glm-5.4"]],
		["is empty", []],
		["holds only a longer id that begins with it", [`${MODEL}-0813`]],
		["holds only a shorter id that it begins with", ["openrouter/deepseek/deepseek-v4"]],
		["holds the same id of another provider", ["nvidia/deepseek/deepseek-v4-pro"]],
	])("starts nothing and says why when the list %s", async (_case, models) => {
		const { route } = await adopted(listOf(models));
		const message = await refusal(route.restart("team-lead-1"));
		expect(message).toContain(MODEL);
		expect(message).toMatch(/list/i);
		expect(opened.calls).toEqual([]);
		expect(route.running?.("team-lead-1")).toBe(false);
	});

	it("checks the list at each restart, so a model that left the list starts nothing until it is back", async () => {
		let models = [MODEL];
		const { route } = await adopted(async () => ({ exitCode: 0, stdout: list(models), stderr: "" }));
		await route.restart("team-lead-1");
		opened.calls[0]?.process.exit(0);
		await vi.waitFor(() => expect(route.running?.("team-lead-1")).toBe(false));
		models = [];
		expect(await refusal(route.restart("team-lead-1"))).toContain(MODEL);
		expect(opened.calls).toHaveLength(1);
		models = [MODEL];
		await route.restart("team-lead-1");
		expect(opened.calls).toHaveLength(2);
	});

	it.each([
		["the list command fails, also with the model in its partial output", async () => ({ exitCode: 1, stdout: list([MODEL]), stderr: "connect ETIMEDOUT" })],
		["the machine cannot be reached", async (): Promise<ListRun> => Promise.reject(new Error("ssh: connect to host studio: Operation timed out"))],
	])("starts nothing and says why when %s", async (_case, answer) => {
		const { route } = await adopted(answer);
		const message = await refusal(route.restart("team-lead-1"));
		expect(message).toContain(MODEL);
		expect(message).toMatch(/list/i);
		expect(opened.calls).toEqual([]);
	});
});

describe("a restart on a model that the list of Pi lacks", () => {
	const NEW = "openrouter/mistralai/mistral-5-flash";
	const ID = "mistralai/mistral-5-flash";
	const ok = (stdout: string): ListRun => ({ exitCode: 0, stdout, stderr: "" });

	/** A Pi route that adopted one stored team lead of `model`. `pi` is the list of Pi, and `openRouter` the public list of OpenRouter. No command reaches a network. */
	async function adopted(model: string, pi: ListRun, openRouter: () => Promise<ListRun>) {
		const commands: string[][] = [];
		const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
			run: async (argv) => {
				if (argv[0] === "cat") return undefined;
				commands.push(argv);
				return readsOpenRouter(argv) ? openRouter() : pi;
			},
		});
		const route = createRpcTeamLeadRoute({ machine, codingHarness: piHarness, sessionDir: "/tmp/priority-dev/sessions" });
		await route.adopt!(record(model));
		return { route, commands, restart: () => route.restart("team-lead-1").then(() => "started", (error: Error) => error.message) };
	}
	const PI_LACKS = ok(modelTable(["openrouter/z-ai/glm-5.4"]));

	it("starts it when the list of OpenRouter holds it", async () => {
		const { restart, commands } = await adopted(NEW, PI_LACKS, async () => ok(openRouterList(["z-ai/glm-5.4", ID])));
		expect(await restart()).toBe("started");
		expect(piHarness.providerListCommand).toBeTypeOf("function");
		expect(commands.filter(readsOpenRouter)).toEqual([piHarness.providerListCommand(NEW)]);
		expect(opened.calls[0]?.options.argv.join(" ")).toContain(ID);
	});

	it.each([
		["neither list holds it", [ "z-ai/glm-5.4" ]],
		["the second list is empty", []],
		["the second list holds only a longer id that begins with it", [`${ID}-0813`]],
		["the second list holds only a shorter id that it begins with", ["mistralai/mistral-5"]],
		["the second list holds the id of another maker", ["other/mistral-5-flash"]],
	])("starts nothing when %s", async (_case, ids) => {
		const { restart, commands } = await adopted(NEW, PI_LACKS, async () => ok(openRouterList(ids)));
		const message = await restart();
		expect(message).toContain(NEW);
		expect(message).toMatch(/list/i);
		expect(commands.filter(readsOpenRouter)).toHaveLength(1);
		expect(opened.calls).toEqual([]);
	});

	it.each([
		["the second list command fails, also with the model in its output", async (): Promise<ListRun> => ({ exitCode: 22, stdout: openRouterList([ID]), stderr: "curl: (22) 503" })],
		["the second list cannot be run", async (): Promise<ListRun> => Promise.reject(new Error("ssh: Operation timed out"))],
		["the second list gives no JSON", async () => ok(`<html>Service unavailable for "id":"${ID}"</html>`)],
		["the second list gives JSON with no list", async () => ok(JSON.stringify({ error: { message: ID } }))],
	])("starts nothing and says why when %s", async (_case, openRouter) => {
		const { restart, commands } = await adopted(NEW, PI_LACKS, openRouter);
		const message = await restart();
		expect(commands.filter(readsOpenRouter)).toHaveLength(1);
		expect(message).toContain(NEW);
		expect(message).toMatch(/list/i);
		expect(opened.calls).toEqual([]);
	});

	it("does not read the second list when the list of Pi holds the model", async () => {
		const { restart, commands } = await adopted(NEW, ok(modelTable([NEW])), async () => Promise.reject(new Error("no network")));
		expect(await restart()).toBe("started");
		expect(commands.filter(readsOpenRouter)).toEqual([]);
	});

	it("does not read the second list for a model of another provider", async () => {
		const { restart, commands } = await adopted("nvidia/mistralai/mistral-5-flash", PI_LACKS, async () => ok(openRouterList([ID, `nvidia/${ID}`])));
		expect(await restart()).toContain(`nvidia/${ID}`);
		expect(commands).toHaveLength(1);
		expect(opened.calls).toEqual([]);
	});

	it("starts nothing when the list of Pi fails, also with the model in the list of OpenRouter", async () => {
		const { restart } = await adopted(NEW, { exitCode: 1, stdout: "", stderr: "pi: not found" }, async () => ok(openRouterList([ID])));
		expect(await restart()).toContain(NEW);
		expect(opened.calls).toEqual([]);
	});
});

describe("piHarness model facts", () => {
	// Lines as `pi --list-models` of Pi 1.10.0 prints them.
	const OUTPUT = [
		"provider    model                          context  max-out  thinking  images",
		"openrouter  deepseek/deepseek-v4-pro-0813  1.0M     393.2K   yes       no    ",
		"openrouter  z-ai/glm-5.4                   1.0M     131.1K   yes       no    ",
		"",
	].join("\n");

	beforeEach(() => {
		for (const member of [piHarness.modelOf, piHarness.modelListArgs, piHarness.modelListed]) expect(member).toBeTypeOf("function");
	});

	it("lists models with --list-models", () => {
		expect(piHarness.modelListArgs()).toContain("--list-models");
	});

	it("matches the provider column and the whole model column", () => {
		expect(piHarness.modelListed(OUTPUT, "openrouter/deepseek/deepseek-v4-pro-0813")).toBe(true);
		expect(piHarness.modelListed(OUTPUT, "openrouter/z-ai/glm-5.4")).toBe(true);
		for (const model of ["openrouter/deepseek/deepseek-v4-pro", "openrouter/z-ai/glm-5", "openrouter/glm-5.4", "z-ai/glm-5.4", "nvidia/z-ai/glm-5.4"]) {
			expect(piHarness.modelListed(OUTPUT, model), model).toBe(false);
		}
	});

	it("finds nothing in the answer of a Pi with no model or no match", () => {
		for (const output of ["", 'No models matching "openrouter/a/b"\n', "No models available. Set OPENROUTER_API_KEY, or add a model such as openrouter/a/b.\n"]) {
			expect(piHarness.modelListed(output, "openrouter/a/b"), output).toBe(false);
		}
	});

	// Moved from model_settings/host_models.test.ts: the adapter now reads the model flags of --pi-arg.
	it("takes each part of the model that the extra arguments name, and the rest from the host", () => {
		expect(piHarness.modelOf("openrouter/deepseek/pro", ["--model", "deepseek/flash"])).toBe("openrouter/deepseek/flash");
		expect(piHarness.modelOf("openrouter/deepseek/pro", ["--provider", "nvidia", "--model", "a/b"])).toBe("nvidia/a/b");
		expect(piHarness.modelOf("openrouter/deepseek/pro", ["--provider", "nvidia"])).toBe("nvidia/deepseek/pro");
		expect(piHarness.modelOf("openrouter/deepseek/pro", ["--verbose"])).toBe("openrouter/deepseek/pro");
	});
});

describe("the model list of a team lead with a launch", { timeout: 30_000 }, () => {
	let fixture: Awaited<ReturnType<typeof openSandboxFixture>>;
	const CHILD = "team-lead-1";

	beforeEach(async () => {
		fixture = await openSandboxFixture();
		vi.stubEnv("PATH", `${join(fixture.dir, "bin")}:${process.env.PATH}`);
		vi.stubEnv("HOME", fixture.home);
		vi.stubEnv("OPENROUTER_API_KEY", undefined);
	});

	afterEach(async () => {
		vi.unstubAllEnvs();
		await fixture.close();
	});

	/** A route on this machine, whose launch script runs for real. The fake Pi lists `models`, and, as Pi does, lists none without its model key. */
	async function adoptedWithLaunch(models: string[], openRouterIds: string[] = [], model = MODEL) {
		const reads: string[][] = [];
		const answer = join(fixture.dir, "models.txt");
		await writeFile(answer, modelTable(models));
		await writeFile(
			fixture.piPath,
			`#!/bin/sh\nkey=$OPENROUTER_API_KEY\nif [ -z "$key" ] && [ "$PRIORITY_KEY_FD" = 3 ] && [ -f "$PI_CODING_AGENT_DIR/extensions/priority-board.ts" ]; then key=$(cat <&3); fi\nif [ -z "$key" ]; then echo "No models available."; exit 0; fi\ncat '${answer}'\n`,
		);
		await chmod(fixture.piPath, 0o755);
		const jobsRoot = dirname(dirname(fixture.workDir));
		await mkdir(fixture.sessionDir, { recursive: true });
		const launch = { vaultDir: fixture.vaultDir, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: fixture.envFile, piPath: fixture.piPath, sandbox: fixture.sandbox } satisfies LaunchOptions;
		const real = standInTeamLeadMachine(fixture.dir);
		// Each command runs for real, but the read of OpenRouter, so no test reaches the network.
		const run: typeof real.ports.run = async (argv, options) => {
			if (!readsOpenRouter(argv)) return real.ports.run(argv, options);
			reads.push([...argv]);
			return { exitCode: 0, stdout: openRouterList(openRouterIds), stderr: "" };
		};
		const route = createRpcTeamLeadRoute({ machine: { ...real, ports: { run }, open: (options) => fakeOpenProcess({}, options) }, codingHarness: piHarness, model: "openrouter/host/model", sessionDir: fixture.sessionDir, jobsRoot, launch });
		await route.adopt!({ ...record(model, CHILD), sessionFile: fixture.sessionFile });
		return { route, reads };
	}

	it("runs with the model key of the team lead, so a listed model starts", async () => {
		const { route } = await adoptedWithLaunch([MODEL]);
		await route.restart(CHILD);
		expect(opened.calls).toHaveLength(1);
	});

	it("refuses a model that this Pi does not list", async () => {
		const { route } = await adoptedWithLaunch([`${MODEL}-0813`]);
		await expect(route.restart(CHILD)).rejects.toThrow(MODEL);
		expect(opened.calls).toEqual([]);
	});

	it("reads the list of OpenRouter with no key, for a model that only that list holds", async () => {
		const { route, reads } = await adoptedWithLaunch([], ["mistralai/mistral-5-flash"], "openrouter/mistralai/mistral-5-flash");
		await route.restart(CHILD);
		expect(opened.calls).toHaveLength(1);
		expect(reads).toHaveLength(1);
		const command = reads[0]!.join(" ");
		for (const secret of [fixture.envFile, "OPENROUTER_API_KEY", "Authorization"]) expect(command).not.toContain(secret);
	});
});
