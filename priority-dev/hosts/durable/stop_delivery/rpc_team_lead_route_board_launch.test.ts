import { execFile } from "node:child_process";
import { lstat, mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEnv, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { teamLeadArgv } from "../secret_sharing/team_lead_launch.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";

// Slice 10: a team lead starts with the board extension in its agent folder. The second machine is this one: the env runs commands and writes files
// in a temporary folder, and the test runs the argv that the route gave to the fake `openProcess`, with a fake bwrap and a fake pi.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

const SOURCE = new URL("../../../team_lead_extension/priority-board.ts", import.meta.url);
const EXTENSION = join("extensions", "priority-board.ts");

let f: SandboxFixture;

beforeEach(async () => {
	resetOpened();
	f = await openSandboxFixture();
});

afterEach(async () => {
	await f.close();
});

function localEnv() {
	const { env } = fakeEnv(f.dir);
	return {
		...env,
		createDir: async (path: string) => {
			await mkdir(path, { recursive: true });
			return { ok: true };
		},
		writeFile: async (path: string, content: string | Uint8Array) => {
			await writeFile(path, content);
			return { ok: true };
		},
		exec: (argv: string[]) =>
			new Promise((resolve) => execFile(argv[0]!, argv.slice(1), (error, stdout, stderr) => resolve({ ok: true, value: { exitCode: error === null ? 0 : 1, stdout, stderr } }))),
	};
}

async function startLead(launch: object) {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	const route = createRpcTeamLeadRoute({ env: localEnv(), sessionDir: f.sessionDir, jobsRoot: join(f.dir, "jobs"), leafId: async () => "leaf-1", launch } as unknown as Parameters<typeof createRpcTeamLeadRoute>[0]);
	return { route, ...(await route.start("Fix the reader")) };
}

const argvOf = (index: number) => [...opened.calls[index]!.options.argv];
const workDirOf = (index: number) => opened.calls[index]!.options.cwd;
const textOf = (path: string) => readFile(path, "utf8").catch(() => `no file ${path}`);

async function filesOf(folder: string): Promise<string[]> {
	const entries = await readdir(folder, { recursive: true, withFileTypes: true });
	return entries.filter((entry) => entry.isFile()).map((entry) => relative(folder, join(entry.parentPath, entry.name))).sort();
}

describe("the launch of a sandboxed team lead", () => {
	it("puts the extension into the fresh agent folder, a copy of the template, and leaves the template as it was", async () => {
		const template = await filesOf(f.template);
		const { sessionFile } = await startLead(f.sandboxedLaunchOptions);
		await f.launch(argvOf(0));
		const agentDir = teamLeadAgentDir(sessionFile);
		expect(await textOf(join(agentDir, EXTENSION))).toBe(await readFile(SOURCE, "utf8"));
		expect(await filesOf(agentDir)).toEqual([...template, EXTENSION].sort());
		expect(await filesOf(f.template)).toEqual(template);
	});

	it("keeps the bwrap argv of today, also after a restart, and gives the extension again to the existing agent folder", async () => {
		const { route, childId, sessionFile } = await startLead(f.sandboxedLaunchOptions);
		const extension = join(teamLeadAgentDir(sessionFile), EXTENSION);
		await f.launch(argvOf(0));
		await rm(extension, { force: true });
		await writeFile(join(teamLeadAgentDir(sessionFile), "kept.json"), "{}");
		await route.restart(childId);
		await f.launch(argvOf(1));
		await f.launch(teamLeadArgv({ ...f.sandboxedLaunchOptions, names: [], sessionFile, workDir: workDirOf(0) }));
		const [first, restarted, today] = await f.bwrapCalls();
		expect(first).toEqual(today);
		expect(restarted).toEqual(today);
		expect(await textOf(extension)).toBe(await readFile(SOURCE, "utf8"));
		expect(await textOf(join(teamLeadAgentDir(sessionFile), "kept.json"))).toBe("{}");
	});
});

// The script writes into the agent folder outside the sandbox, and the lead can leave a link there between two starts.
describe("the restart of a sandboxed team lead that left a link in its agent folder", () => {
	/** Start a lead, let `plant` replace a part of its agent folder, restart it, and return its agent folder. */
	async function restartedAfter(plant: (agentDir: string) => Promise<void>): Promise<string> {
		const { route, childId, sessionFile } = await startLead(f.sandboxedLaunchOptions);
		const agentDir = teamLeadAgentDir(sessionFile);
		await f.launch(argvOf(0));
		await plant(agentDir);
		await route.restart(childId);
		await f.launch(argvOf(1));
		return agentDir;
	}

	/** A folder outside the agent folder, with a file of the name of the extension. */
	async function otherFolder(): Promise<string> {
		const folder = join(f.dir, "other");
		await mkdir(folder);
		await writeFile(join(folder, "priority-board.ts"), "not the extension");
		return folder;
	}

	async function expectRealExtension(agentDir: string): Promise<void> {
		for (const path of [agentDir, join(agentDir, "extensions"), join(agentDir, EXTENSION)]) expect((await lstat(path)).isSymbolicLink()).toBe(false);
		expect(await textOf(join(agentDir, EXTENSION))).toBe(await readFile(SOURCE, "utf8"));
	}

	it("writes nothing through a linked extensions folder", async () => {
		const other = await otherFolder();
		const agentDir = await restartedAfter(async (agent) => {
			await rm(join(agent, "extensions"), { recursive: true });
			await symlink(other, join(agent, "extensions"));
		});
		expect(await filesOf(other)).toEqual(["priority-board.ts"]);
		expect(await textOf(join(other, "priority-board.ts"))).toBe("not the extension");
		await expectRealExtension(agentDir);
	});

	it("writes nothing through a linked extension file", async () => {
		const target = join(await otherFolder(), "priority-board.ts");
		const agentDir = await restartedAfter(async (agent) => {
			await rm(join(agent, EXTENSION));
			await symlink(target, join(agent, EXTENSION));
		});
		expect(await textOf(target)).toBe("not the extension");
		await expectRealExtension(agentDir);
	});

	it("writes nothing through a linked agent folder, and copies the template again", async () => {
		const other = await otherFolder();
		const agentDir = await restartedAfter(async (agent) => {
			await rm(agent, { recursive: true });
			await symlink(other, agent);
		});
		expect(await filesOf(other)).toEqual(["priority-board.ts"]);
		expect(await textOf(join(other, "priority-board.ts"))).toBe("not the extension");
		expect(await filesOf(agentDir)).toEqual([...(await filesOf(f.template)), EXTENSION].sort());
		await expectRealExtension(agentDir);
	});
});

describe("the launch of a team lead with no sandbox", () => {
	it("still gives Pi the extension, at the start and after a restart", async () => {
		const { route, childId } = await startLead(f.launchOptions);
		// Without a sandbox, Pi reads `$HOME/.pi/agent`; a file that the argv names with `-e` or `--extension` counts too.
		const loaded = async () => {
			const args = (await f.seen())?.args ?? [];
			const named = args.filter((_, i) => args[i - 1] === "-e" || args[i - 1] === "--extension").find((path) => path.endsWith("priority-board.ts"));
			return textOf(named ?? join(f.home, ".pi", "agent", EXTENSION));
		};
		await f.launch(argvOf(0), workDirOf(0));
		expect(await loaded()).toBe(await readFile(SOURCE, "utf8"));
		await rm(join(f.home, ".pi"), { recursive: true, force: true });
		await route.restart(childId);
		await f.launch(argvOf(1), workDirOf(1));
		expect(await loaded()).toBe(await readFile(SOURCE, "utf8"));
	});
});
