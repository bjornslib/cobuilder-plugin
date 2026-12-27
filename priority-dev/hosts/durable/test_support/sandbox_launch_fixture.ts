import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";

const run = promisify(execFile);

export const SECRET_A = "p@ss w$rd \"q\" 'x' end";
export const SECRET_B = "not-for-this-lead-6e1f";
export const KEY = "or-key-abcdef123456";
export const OTHER = "must-not-reach-pi-31ab";

/**
 * A fake `bwrap`: a program that writes its argument list as one JSON line to `calls`, then applies --setenv, --unsetenv, --clearenv, and --chdir
 * and runs the command after the options, as bubblewrap does, with no isolation. With `fail`, it prints a refusal and exits 1 before it runs anything.
 */
function fakeBwrapSource(calls: string, fail: boolean): string {
	return `#!${process.execPath}
const fs = require("node:fs");
const cp = require("node:child_process");
const argv = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify(argv) + "\\n");
if (${fail}) { console.error("bwrap: setting up uid map: Permission denied"); process.exit(1); }
const arity = { "--tmpfs": 1, "--proc": 1, "--dev": 1, "--dir": 1, "--chdir": 1, "--remount-ro": 1, "--unsetenv": 1, "--hostname": 1, "--cap-drop": 1, "--cap-add": 1, "--bind": 2, "--bind-try": 2, "--ro-bind": 2, "--ro-bind-try": 2, "--dev-bind": 2, "--dev-bind-try": 2, "--symlink": 2, "--setenv": 2 };
let env = { ...process.env };
let cwd;
let i = 0;
while (i < argv.length) {
  const t = argv[i];
  if (t === "--") { i++; break; }
  if (!t.startsWith("--")) break;
  const n = arity[t] ?? 0;
  if (t === "--setenv") env[argv[i + 1]] = argv[i + 2];
  else if (t === "--unsetenv") delete env[argv[i + 1]];
  else if (t === "--clearenv") env = { PATH: env.PATH };
  else if (t === "--chdir") cwd = argv[i + 1];
  i += 1 + n;
}
const inner = argv.slice(i);
// Bubblewrap keeps inherited descriptors. Node passes only 0 to 2 on, so hand the key pipe on 3 on by name.
const fd3 = env.PRIORITY_KEY_FD === "3";
const r = cp.spawnSync(inner[0], inner.slice(1), { env, cwd, stdio: fd3 ? [0, 1, 2, 3] : "inherit" });
process.exit(r.status ?? 1);
`;
}

export type Seen = { args: string[]; env: Record<string, string>; cwd: string };

/**
 * The machine of one team lead for the launch tests: a vault, a .env, a template agent folder, a fake nvm, a fake pi install, and a fake `bwrap` on PATH.
 * Every path is a real path (no symlink), so a path that the script reads from `$PWD` equals the path here. `launch(argv, cwd)` runs an argv with a clean
 * environment (PATH and HOME only), as the team lead machine does, and `seen()` is what the fake pi saw.
 */
export async function openSandboxFixture(o: { bwrapFails?: boolean } = {}) {
	const dir = await realpath(await mkdtemp(join(tmpdir(), "sandbox-launch-")));
	const home = join(dir, "home");
	const vaultDir = join(dir, "home", "vault");
	const envFile = join(dir, "home", "priority-dev-vision", ".env");
	const template = join(dir, "home", "priority-dev-vision", "team-lead-agent");
	const nvmDir = join(dir, "home", ".nvm");
	const piInstall = join(dir, "home", "priority-dev-vision", "pi-cli");
	const piPath = join(piInstall, "node_modules", ".bin", "pi");
	const jobDir = join(dir, "jobs", "team-lead-1");
	const workDir = join(jobDir, "work");
	const sessionDir = join(jobDir, "session");
	const sessionFile = join(sessionDir, "team-lead-1.jsonl");
	const binDir = join(dir, "bin");
	const calls = join(dir, "bwrap-calls.jsonl");
	for (const folder of [vaultDir, join(template, "npm", "node_modules", "@tintinweb", "pi-subagents"), nvmDir, dirname(piPath), workDir, sessionDir, binDir, dirname(envFile)]) await mkdir(folder, { recursive: true });
	await writeFile(join(vaultDir, "SECRET_A"), `${SECRET_A}\n`, { mode: 0o600 });
	await writeFile(join(vaultDir, "SECRET_B"), `${SECRET_B}\n`, { mode: 0o600 });
	await writeFile(envFile, `OPENROUTER_API_KEY=${KEY}\nOTHER_PROVIDER_SECRET=${OTHER}\n`);
	await writeFile(join(template, "settings.json"), JSON.stringify({ packages: ["npm:@tintinweb/pi-subagents"], defaultProvider: "openrouter", defaultModel: "deepseek/deepseek-v4-pro-0813" }));
	await writeFile(join(template, "npm", "node_modules", "@tintinweb", "pi-subagents", "package.json"), '{"name":"@tintinweb/pi-subagents"}');
	// npm writes this file last, so it marks a complete install.
	await writeFile(join(template, "npm", "node_modules", ".package-lock.json"), '{"name":"team-lead-agent","lockfileVersion":3}');
	await writeFile(join(nvmDir, "nvm.sh"), "export FAKE_NVM=loaded\n");
	await writeFile(join(workDir, "notes.txt"), "the workspace\n");
	await writeFile(piPath, `#!/bin/sh\nfor a in "$@"; do printf '%s\\0' "$a"; done > "${dir}/args.bin"\nenv > "${dir}/env.txt"\npwd > "${dir}/cwd.txt"\n`);
	await chmod(piPath, 0o755);
	await writeFile(join(binDir, "bwrap"), fakeBwrapSource(calls, o.bwrapFails === true));
	await chmod(join(binDir, "bwrap"), 0o755);

	const sandbox = { readOnly: [nvmDir, piInstall], nvmDir, agentTemplateDir: template };
	return {
		dir,
		home,
		vaultDir,
		envFile,
		template,
		nvmDir,
		piInstall,
		piPath,
		workDir,
		sessionDir,
		sessionFile,
		sandbox,
		/** The launch setting without and with the sandbox. */
		launchOptions: { codingHarness: piHarness, vaultDir, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile, piPath, piArgs: ["--provider", "openrouter", "--model", "some/model"] },
		sandboxedLaunchOptions: { codingHarness: piHarness, vaultDir, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile, piPath, piArgs: ["--provider", "openrouter", "--model", "some/model"], sandbox },
		async launch(argv: string[], cwd: string = dir): Promise<void> {
			await run(argv[0] as string, argv.slice(1), { cwd, env: { PATH: `${binDir}:${process.env.PATH ?? "/usr/bin:/bin"}`, HOME: home } });
		},
		/** The argument list of each `bwrap` run, in order. */
		async bwrapCalls(): Promise<string[][]> {
			const text = await readFile(calls, "utf8").catch(() => "");
			return text
				.split("\n")
				.filter((line) => line !== "")
				.map((line) => JSON.parse(line) as string[]);
		},
		async seen(): Promise<Seen | null> {
			const args = await readFile(join(dir, "args.bin"), "latin1").catch(() => null);
			if (args === null) return null;
			const env: Record<string, string> = {};
			for (const line of (await readFile(join(dir, "env.txt"), "utf8")).split("\n")) {
				const at = line.indexOf("=");
				if (at > 0) env[line.slice(0, at)] = line.slice(at + 1);
			}
			return { args: args.split("\0").slice(0, -1), env, cwd: (await readFile(join(dir, "cwd.txt"), "utf8")).trim() };
		},
		async exists(path: string): Promise<boolean> {
			return stat(path).then(
				() => true,
				() => false,
			);
		},
		async close(): Promise<void> {
			await rm(dir, { recursive: true, force: true });
		},
	};
}

export type SandboxFixture = Awaited<ReturnType<typeof openSandboxFixture>>;
