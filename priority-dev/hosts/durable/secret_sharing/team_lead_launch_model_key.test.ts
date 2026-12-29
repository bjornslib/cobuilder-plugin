import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportOf } from "../test_support/host_modules.ts";
import { openSandboxFixture, SECRET_A, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { loadSandboxedInspectorArgv, loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";

// Slice 25, The model key is not in a team lead shell. The real launch script runs with a fake `pi` that records its argv and environment,
// the environment of a child of its own, and what it reads from the pipe on file descriptor 3.

const run = promisify(execFile);
const OR_KEY = "or-key-abcdef123456";
const NV_KEY = "nv-key=55aa'bb$cc";
const OL_KEY = "ol-key-77dd88ee99";
const TOKEN = "ghp_model_key_token_91";
const PROVIDER_NAMES = ["OPENROUTER_API_KEY", "NVIDIA_API_KEY", "OLLAMA_API_KEY"];
/** What the host machine may already hold. None of it may reach a team lead. */
const INHERITED = { OPENROUTER_API_KEY: "inherited-or-000111", NVIDIA_API_KEY: "inherited-nv-000222", OLLAMA_API_KEY: "inherited-ol-000333" };

let f: SandboxFixture;

beforeEach(async () => {
	f = await openSandboxFixture();
	await writeFile(f.envFile, [`OPENROUTER_API_KEY="${OR_KEY}"`, `export NVIDIA_API_KEY=${NV_KEY}`, `OLLAMA_API_KEY='${OL_KEY}'`, "OTHER_MODEL_KEY=other-model-key-4411", ""].join("\n"));
	await writeFile(join(f.vaultDir, "GITHUB_PERSONAL_ACCESS_TOKEN"), `${TOKEN}\n`, { mode: 0o600 });
	await writeFile(
		f.piPath,
		`#!/bin/sh\nfor a in "$@"; do printf '%s\\0' "$a"; done > "${f.dir}/args.bin"\nenv > "${f.dir}/env.txt"\npwd > "${f.dir}/cwd.txt"\nif [ -p /dev/fd/3 ]; then cat <&3 > "${f.dir}/fd3.txt"; exec 3<&-; fi\nsh -c env > "${f.dir}/child.txt"\n`,
	);
});

afterEach(async () => {
	await f.close();
});

const MODES = [
	["a lead with no sandbox and the board extension (mode 0)", () => ({ ...f.launchOptions, boardExtension: true })],
	["a sandboxed lead (mode 1)", () => f.sandboxedLaunchOptions],
] as const;

async function leadArgv(options: object, modelKeyEnv: string[], names: string[] = []) {
	const teamLeadArgv = await loadSandboxedTeamLeadArgv();
	return teamLeadArgv({ ...(options as typeof f.launchOptions), modelKeyEnv, names, sessionFile: f.sessionFile, workDir: f.workDir });
}

const read = (name: string) => readFile(join(f.dir, name), "utf8").catch(() => "");
const lines = (text: string) => text.split("\n").filter((line) => line !== "");

async function launch(argv: string[]) {
	await run(argv[0] as string, argv.slice(1), { env: { PATH: `${join(f.dir, "bin")}:${process.env.PATH ?? "/usr/bin:/bin"}`, HOME: f.home, ...INHERITED } });
	const seen = await f.seen();
	const names = (text: string) => lines(text).map((line) => line.slice(0, line.indexOf("=")));
	return { env: seen?.env ?? {}, args: seen?.args ?? [], childNames: names(await read("child.txt")), childText: await read("child.txt"), pipe: lines(await read("fd3.txt")).sort() };
}

describe.each(MODES)("the model key of %s", (_mode, options) => {
	it("is in no environment variable and no argument of pi, and arrives unquoted as a NAME=value line on fd 3", async () => {
		const argv = await leadArgv(options(), ["OPENROUTER_API_KEY"]);
		expect(argv.join("\n")).not.toContain(OR_KEY);
		const seen = await launch(argv);
		for (const name of PROVIDER_NAMES) expect(Object.keys(seen.env)).not.toContain(name);
		expect(seen.args.join("\n")).not.toContain(OR_KEY);
		expect(seen.pipe).toEqual([`OPENROUTER_API_KEY=${OR_KEY}`]);
		expect(seen.env.PRIORITY_KEY_FD).toBe("3");
	});

	it("gives several keys on fd 3, each value literal", async () => {
		const seen = await launch(await leadArgv(options(), ["OPENROUTER_API_KEY", "NVIDIA_API_KEY", "OLLAMA_API_KEY"]));
		expect(seen.pipe).toEqual([`NVIDIA_API_KEY=${NV_KEY}`, `OLLAMA_API_KEY=${OL_KEY}`, `OPENROUTER_API_KEY=${OR_KEY}`]);
		for (const name of PROVIDER_NAMES) expect(Object.keys(seen.env)).not.toContain(name);
	});

	it("is not seen by a child of pi", async () => {
		const seen = await launch(await leadArgv(options(), ["OPENROUTER_API_KEY"]));
		expect(seen.childNames).toContain("PATH");
		for (const name of PROVIDER_NAMES) expect(seen.childNames).not.toContain(name);
		for (const value of [OR_KEY, ...Object.values(INHERITED)]) expect(seen.childText).not.toContain(value);
	});

	it("stays in the environment when its name has no known provider", async () => {
		const seen = await launch(await leadArgv(options(), ["OPENROUTER_API_KEY", "OTHER_MODEL_KEY"]));
		expect(seen.env.OTHER_MODEL_KEY).toBe("other-model-key-4411");
		expect(seen.pipe).toEqual([`OPENROUTER_API_KEY=${OR_KEY}`]);
	});

	it("leaves a vault secret that has the name of a model key in the environment: the goal gave it to the lead", async () => {
		await writeFile(join(f.vaultDir, "OPENROUTER_API_KEY"), "vault-grant-0099887766\n", { mode: 0o600 });
		const seen = await launch(await leadArgv(options(), ["OPENROUTER_API_KEY"], ["OPENROUTER_API_KEY"]));
		expect(seen.env.OPENROUTER_API_KEY).toBe("vault-grant-0099887766");
		expect(seen.pipe).toEqual([`OPENROUTER_API_KEY=${OR_KEY}`]);
	});

	it("leaves the vault secrets and the GitHub token in the environment of the lead", async () => {
		const seen = await launch(await leadArgv(options(), ["OPENROUTER_API_KEY"], ["SECRET_A", "GITHUB_PERSONAL_ACCESS_TOKEN"]));
		expect(seen.env.SECRET_A).toBe(SECRET_A);
		expect(seen.env.GH_TOKEN).toBe(TOKEN);
		expect(seen.env.GITHUB_TOKEN).toBe(TOKEN);
		expect(Object.keys(seen.env)).not.toContain("OPENROUTER_API_KEY");
	});

	it("still fails the launch, with no pi, when the .env does not hold it", async () => {
		const argv = await leadArgv(options(), ["MISSING_API_KEY"]);
		await expect(launch(argv)).rejects.toThrow(/holds no MISSING_API_KEY/);
		expect(await f.seen()).toBeNull();
	});
});

describe("a launch that is not a team lead with the extension", () => {
	it.each([
		["with no sandbox", () => f.launchOptions],
		["with a sandbox", () => f.sandboxedLaunchOptions],
	])("gives the inspector %s the key in its environment and no pipe", async (_case, options) => {
		const inspectorArgv = await loadSandboxedInspectorArgv();
		const seen = await launch(inspectorArgv(options(), ["-p", "q"], f.workDir));
		expect(seen.env.OPENROUTER_API_KEY).toBe(OR_KEY);
		expect(seen.pipe).toEqual([]);
		expect(Object.keys(seen.env)).not.toContain("PRIORITY_KEY_FD");
	});

	it("gives git in the sandbox no key pipe marker", async () => {
		const gitArgv = await exportOf<(o: object) => string[]>("../secret_sharing/team_lead_launch.ts", "gitArgv");
		await writeFile(join(f.dir, "bin", "git"), `#!/bin/sh\nenv > "${f.dir}/git-env.txt"\n`, { mode: 0o755 });
		await launch(gitArgv({ vaultDir: f.vaultDir, names: [], readOnly: [], writable: [], workDir: f.workDir, args: ["status"] }));
		const env = await read("git-env.txt");
		expect(env).toContain("GIT_TERMINAL_PROMPT=0");
		expect(env).not.toContain("PRIORITY_KEY_FD");
	});

	it("gives a lead with no extension, which nothing would read fd 3 for, the key in its environment", async () => {
		const seen = await launch(await leadArgv(f.launchOptions, ["OPENROUTER_API_KEY"]));
		expect(seen.env.OPENROUTER_API_KEY).toBe(OR_KEY);
		expect(seen.pipe).toEqual([]);
		expect(Object.keys(seen.env)).not.toContain("PRIORITY_KEY_FD");
	});
});
