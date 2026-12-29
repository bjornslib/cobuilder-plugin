import { spawnSync } from "node:child_process";
import { chmod, mkdir, readdir, readFile, symlink, writeFile } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";
import { modelTable, standInTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { KEY, openSandboxFixture, OTHER, SECRET_A, SECRET_B } from "../test_support/sandbox_launch_fixture.ts";
import { createRpcTeamLeadRoute } from "./rpc_team_lead_route.ts";
import type { TeamLeadRecord } from "./team_lead_route.ts";

// openrig-borrowings slice 12: the real Pi is a `#!/usr/bin/env node` program, and on the team lead machine only `<nvmDir>/nvm.sh` puts node on
// the PATH (an ssh command has a bare PATH). The model list runs for real here, with such a program and such a PATH.

const MODEL = "openrouter/deepseek/deepseek-v4-pro";
const CHILD = "team-lead-1";
/** The tools that the launch script may call. No node is among them. */
const TOOLS = ["bash", "sh", "cat", "dirname", "readlink", "rm", "mkdir", "cp", "mv"];

let fixture: Awaited<ReturnType<typeof openSandboxFixture>>;
let bare: string;

const pathOf = (name: string) => spawnSync("/bin/sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).stdout.trim();

beforeEach(async () => {
	resetOpened();
	fixture = await openSandboxFixture();
	const tools = join(fixture.dir, "tools");
	await mkdir(tools);
	for (const name of TOOLS) await symlink(pathOf(name), join(tools, name));
	bare = [join(fixture.dir, "bin"), tools].join(delimiter);
	vi.stubEnv("HOME", fixture.home);
	for (const name of ["OPENROUTER_API_KEY", "NVM_DIR", "BASH_ENV", "PI_CODING_AGENT_DIR", "PRIORITY_KEY_FD", "GH_TOKEN"]) vi.stubEnv(name, undefined);
});

afterEach(async () => {
	vi.unstubAllEnvs();
	await fixture.close();
});

const read = (name: string) => readFile(join(fixture.dir, name), "utf8").catch(() => "");

/** A node install under `nvmDir`, and an `nvm.sh` that puts it on the PATH. Nothing else does. */
async function installNvm(nvmDir: string) {
	const bin = join(nvmDir, "versions", "node", "bin");
	await mkdir(bin, { recursive: true });
	await symlink(process.execPath, join(bin, "node"));
	const quoted = `'${bin.replaceAll("'", `'\\''`)}'`;
	await writeFile(join(nvmDir, "nvm.sh"), `export PATH=${quoted}:"$PATH"\n`);
	return bin;
}

/** A Pi as npm installs it: a node script. It records what it got, and, as Pi does, lists no model without its model key. */
async function installNodePi() {
	await writeFile(
		fixture.piPath,
		`#!/usr/bin/env node
const fs = require("node:fs");
fs.writeFileSync(${JSON.stringify(join(fixture.dir, "list-args.json"))}, JSON.stringify(process.argv.slice(2)));
fs.writeFileSync(${JSON.stringify(join(fixture.dir, "list-env.json"))}, JSON.stringify(process.env));
process.stdout.write(process.env.OPENROUTER_API_KEY ? ${JSON.stringify(modelTable([MODEL]))} : "No models available.\\n");
`,
	);
	await chmod(fixture.piPath, 0o755);
}

/** What the team lead may have left in the folders that it can write: an `nvm.sh` and a `node` that record that they ran. */
async function plantInLeadFolders() {
	const agentDir = teamLeadAgentDir(fixture.sessionFile);
	const marker = join(fixture.dir, "lead-code-ran");
	for (const folder of [agentDir, fixture.workDir, dirname(fixture.sessionFile)]) {
		await mkdir(join(folder, "bin"), { recursive: true });
		await writeFile(join(folder, "nvm.sh"), `echo "${folder}" >> '${marker}'\n`);
		await writeFile(join(folder, "bin", "node"), `#!/bin/sh\necho "${folder}" >> '${marker}'\n`, { mode: 0o755 });
	}
	await mkdir(join(agentDir, "extensions"), { recursive: true });
	await writeFile(join(agentDir, "extensions", "priority-board.ts"), "throw new Error('planted');\n");
	return agentDir;
}

/** A restart of a stored sandboxed lead that was given no secret. Every command of the host runs for real; the team lead itself is faked. */
async function restart(sandbox: LaunchOptions["sandbox"]) {
	const launch = { vaultDir: fixture.vaultDir, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: fixture.envFile, piPath: fixture.piPath, ...(sandbox && { sandbox }) } satisfies LaunchOptions;
	const real = standInTeamLeadMachine(fixture.dir);
	const lists: { argv: string[]; exitCode: number; stderr: string }[] = [];
	const run: typeof real.ports.run = async (argv, options) => {
		const result = await real.ports.run(argv, options);
		// The restart also looks for processes of the old run, and that command is not a list.
		if (!argv.includes("kill-marked")) lists.push({ argv: [...argv], exitCode: result.exitCode, stderr: result.stderr });
		return result;
	};
	const jobsRoot = dirname(dirname(fixture.workDir));
	const route = createRpcTeamLeadRoute({ machine: { ...real, ports: { run }, open: (options) => fakeOpenProcess({}, options) }, codingHarness: piHarness, model: "openrouter/host/model", sessionDir: fixture.sessionDir, ...(sandbox && { jobsRoot }), launch });
	await route.adopt!({ childId: CHILD, task: "Fix the reader", sessionFile: fixture.sessionFile, secrets: [], writable: [], startedAt: 1, model: MODEL } as TeamLeadRecord);
	const outcome = await route.restart(CHILD).then(() => "started", (error: Error) => error.message);
	return { outcome, lists };
}

describe("the model list with a Pi that needs node from nvm", { timeout: 30_000 }, () => {
	it.each([".nvm", "nvm of $HOME 'x'"])("loads node from nvm.sh of the nvm folder %s", async (folder) => {
		const nvmDir = join(fixture.home, folder);
		await installNvm(nvmDir);
		await installNodePi();
		vi.stubEnv("PATH", bare);
		// The control: with this PATH alone, the Pi cannot start.
		expect(spawnSync(fixture.piPath, [], { env: { PATH: bare } }).status).toBe(127);

		const { outcome, lists } = await restart({ ...fixture.sandbox, nvmDir, readOnly: [nvmDir, fixture.piInstall] });

		expect(lists.map(({ exitCode, stderr }) => ({ exitCode, stderr }))).toEqual([{ exitCode: 0, stderr: "" }]);
		expect(outcome).toBe("started");
		expect(JSON.parse(await read("list-args.json"))).toEqual(piHarness.modelListArgs());
		expect(opened.calls).toHaveLength(1);
	});

	it("still gets no sandbox, no secret that the lead was not given, and nothing from the agent folder of the lead", async () => {
		const agentDir = await plantInLeadFolders();
		const before = (await readdir(agentDir, { recursive: true })).sort();
		await installNvm(fixture.nvmDir);
		await installNodePi();
		vi.stubEnv("PATH", bare);

		const { lists } = await restart(fixture.sandbox);

		expect(lists).toHaveLength(1);
		expect(lists[0]!.exitCode, lists[0]!.stderr).toBe(0);
		expect(await fixture.bwrapCalls()).toEqual([]);
		const env = await read("list-env.json");
		expect(env).toContain(KEY);
		for (const secret of [SECRET_A, SECRET_B, OTHER]) expect(env).not.toContain(JSON.stringify(secret).slice(1, -1));
		for (const text of [env, lists[0]!.argv.join("\n")]) {
			for (const path of [agentDir, fixture.workDir, fixture.sessionFile]) expect(text).not.toContain(path);
		}
		expect(Object.keys(JSON.parse(env))).not.toContain("PRIORITY_KEY_FD");
		expect(await read("lead-code-ran")).toBe("");
		expect((await readdir(agentDir, { recursive: true })).sort()).toEqual(before);
	});

	it("still works with no sandbox setting, so with no nvm folder, on a PATH that has node", async () => {
		const bin = await installNvm(join(fixture.home, "elsewhere"));
		await installNodePi();
		vi.stubEnv("PATH", `${bare}${delimiter}${bin}`);

		const { outcome, lists } = await restart(undefined);

		expect(lists.map(({ exitCode, stderr }) => ({ exitCode, stderr }))).toEqual([{ exitCode: 0, stderr: "" }]);
		expect(outcome).toBe("started");
		expect(JSON.parse(await read("list-args.json"))).toEqual(piHarness.modelListArgs());
	});
});
