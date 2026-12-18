import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadTeamLeadArgv } from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name: teamLeadArgv. The tests run the script that it builds with a real bash, against a fake `pi` that records its arguments and its
// environment, so they check the effect: which variables the team lead gets, and that no value reaches an argv or runs as a command.

const run = promisify(execFile);

const SECRET_A = "p@ss w$rd \"q\" 'x' \\ `echo gone` end";
const SECRET_B = "not-for-this-lead-6e1f";
const KEY = "or-key-abcdef123456";

let dir: string;
let vaultDir: string;
let envFile: string;
let piPath: string;
let home: string;
/** A value that a shell would run or expand if it read the line as a command. */
let tricky: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "team-lead-launch-"));
	vaultDir = join(dir, "vault");
	home = join(dir, "home");
	envFile = join(dir, "dot.env");
	piPath = join(dir, "fake-pi");
	tricky = "a$(touch " + join(dir, "PWNED") + ")b`touch " + join(dir, "PWNED2") + "`$HOME";
	await mkdir(vaultDir);
	await mkdir(home);
	await writeFile(join(vaultDir, "SECRET_A"), `${SECRET_A}\n`, { mode: 0o600 });
	await writeFile(join(vaultDir, "SECRET_B"), `${SECRET_B}\n`, { mode: 0o600 });
	await writeFile(
		envFile,
		[
			"# the keys of the team lead machine",
			`OPENROUTER_API_KEY=${KEY}`,
			`OPENROUTER_API_KEY_SUFFIX=not-the-key-0000`,
			"export SECOND_KEY=second-key-98765432",
			`TRICKY_KEY=${tricky}`,
			"OTHER_PROVIDER_SECRET=must-not-reach-pi-31ab",
			`UNRELATED=$(touch ${join(dir, "pwned-unrelated")})`,
			"",
		].join("\n"),
	);
	await writeFile(piPath, `#!/bin/sh\nfor a in "$@"; do printf '%s\\0' "$a"; done > "${dir}/args.bin"\nenv > "${dir}/env.txt"\n`);
	await chmod(piPath, 0o755);
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const base = () => ({ vaultDir, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile, piPath, sessionFile: join(dir, "sessions", "team-lead-1.jsonl"), piArgs: ["--provider", "openrouter", "--model", "some/model"] });

async function exists(path: string): Promise<boolean> {
	return stat(path).then(
		() => true,
		() => false,
	);
}

/** Run the argv with a clean environment, as a team lead machine would: only PATH and HOME. The result is what the fake pi saw. */
async function launch(argv: string[]) {
	await run(argv[0] as string, argv.slice(1), { env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: home } });
	const args = (await readFile(join(dir, "args.bin"), "latin1")).split("\0").slice(0, -1);
	const env: Record<string, string> = {};
	for (const line of (await readFile(join(dir, "env.txt"), "utf8")).split("\n")) {
		const at = line.indexOf("=");
		if (at > 0) env[line.slice(0, at)] = line.slice(at + 1);
	}
	return { args, env };
}

describe("teamLeadArgv", () => {
	it("is a bash -c script, and no secret value or key value is in the argv", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const argv = teamLeadArgv({ ...base(), names: ["SECRET_A"] });
		expect(argv.slice(0, 2)).toEqual(["bash", "-c"]);
		const text = argv.join("\n");
		for (const value of [SECRET_A, SECRET_B, KEY, "must-not-reach-pi-31ab", "second-key-98765432"]) expect(text).not.toContain(value);
	});

	it("gives the team lead the named secret and the model key, and no other secret of the vault and no other variable of the .env", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const { env } = await launch(teamLeadArgv({ ...base(), names: ["SECRET_A"] }));
		expect(env.SECRET_A).toBe(SECRET_A);
		expect(env.OPENROUTER_API_KEY).toBe(KEY);
		expect(Object.keys(env)).not.toContain("SECRET_B");
		expect(Object.keys(env)).not.toContain("OTHER_PROVIDER_SECRET");
		expect(Object.keys(env)).not.toContain("OPENROUTER_API_KEY_SUFFIX");
		expect(Object.keys(env)).not.toContain("SECOND_KEY");
		expect(Object.keys(env)).not.toContain("UNRELATED");
		expect(JSON.stringify(env)).not.toContain(SECRET_B);
		expect(JSON.stringify(env)).not.toContain("must-not-reach-pi-31ab");
	});

	it("gives only the model key when it names no secret, and reads no vault file", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const { env } = await launch(teamLeadArgv({ ...base(), names: [] }));
		expect(env.OPENROUTER_API_KEY).toBe(KEY);
		expect(Object.keys(env)).not.toContain("SECRET_A");
		expect(Object.keys(env)).not.toContain("SECRET_B");
		expect(Object.keys(env)).not.toContain("OTHER_PROVIDER_SECRET");
	});

	it("gives several named secrets and several model key variables, each by name", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const { env } = await launch(teamLeadArgv({ ...base(), modelKeyEnv: ["OPENROUTER_API_KEY", "SECOND_KEY"], names: ["SECRET_A", "SECRET_B"] }));
		expect(env.SECRET_A).toBe(SECRET_A);
		expect(env.SECRET_B).toBe(SECRET_B);
		expect(env.OPENROUTER_API_KEY).toBe(KEY);
		expect(env.SECOND_KEY).toBe("second-key-98765432");
		expect(Object.keys(env)).not.toContain("OTHER_PROVIDER_SECRET");
	});

	it("takes the value of a vault file as it is, with the final line break dropped, and never runs it", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const { env } = await launch(teamLeadArgv({ ...base(), names: ["SECRET_A"] }));
		expect(env.SECRET_A).toBe(SECRET_A);
	});

	it("reads a model key from the .env by name only: its value is literal text, and no line of the file runs", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const { env } = await launch(teamLeadArgv({ ...base(), modelKeyEnv: ["TRICKY_KEY"], names: [] }));
		expect(env.TRICKY_KEY).toBe(tricky);
		expect(await exists(join(dir, "PWNED"))).toBe(false);
		expect(await exists(join(dir, "PWNED2"))).toBe(false);
		expect(await exists(join(dir, "pwned-unrelated"))).toBe(false);
	});

	it("runs the real pi with --mode rpc --session <file> and the extra arguments, even when the file name holds a space or a quote", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const sessionFile = join(dir, "my sessions", "it's a lead.jsonl");
		const { args } = await launch(teamLeadArgv({ ...base(), sessionFile, names: [] }));
		expect(args).toEqual(["--mode", "rpc", "--session", sessionFile, "--provider", "openrouter", "--model", "some/model"]);
	});

	it("does not start pi when the vault holds no file of a named secret", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const argv = teamLeadArgv({ ...base(), names: ["NOT_IN_THE_VAULT"] });
		await expect(launch(argv)).rejects.toThrow();
		expect(await exists(join(dir, "env.txt"))).toBe(false);
		expect(await exists(join(dir, "args.bin"))).toBe(false);
	});

	it("refuses a secret name or a key name that is not [A-Z][A-Z0-9_]*, so that no name can write a command", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		for (const bad of ["a_lower", "WITH SPACE", "X;touch /tmp/p", "../ESCAPE", "$(id)", "", "1START"]) {
			expect(() => teamLeadArgv({ ...base(), names: [bad] }), `secret name ${JSON.stringify(bad)}`).toThrow();
			expect(() => teamLeadArgv({ ...base(), modelKeyEnv: [bad], names: [] }), `key name ${JSON.stringify(bad)}`).toThrow();
		}
	});

	it("maps a named GitHub token to GH_TOKEN and GITHUB_TOKEN, and maps no other secret", async () => {
		const token = "ghp_launch_token_4c8a";
		await writeFile(join(vaultDir, "GITHUB_PERSONAL_ACCESS_TOKEN"), `${token}\n`, { mode: 0o600 });
		const teamLeadArgv = await loadTeamLeadArgv();
		const { env } = await launch(teamLeadArgv({ ...base(), names: ["GITHUB_PERSONAL_ACCESS_TOKEN", "SECRET_A"] }));
		expect(env.GITHUB_PERSONAL_ACCESS_TOKEN).toBe(token);
		expect(env.GH_TOKEN).toBe(token);
		expect(env.GITHUB_TOKEN).toBe(token);
		expect(env.SECRET_A).toBe(SECRET_A);
		expect(Object.keys(env)).not.toContain("SECRET_B");
	});
});
