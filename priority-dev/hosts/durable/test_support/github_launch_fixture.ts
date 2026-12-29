import { spawn } from "node:child_process";
import { chmod, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { exportOf } from "./host_modules.ts";
import type { SandboxFixture } from "./sandbox_launch_fixture.ts";

/**
 * The pinned contract of the GitHub token of a team lead (slice 28, Team leads push and open pull requests, epic E12).
 *
 * The vault holds the fine-grained token as GITHUB_PERSONAL_ACCESS_TOKEN. A team lead whose secret names include it gets, inside its sandbox:
 * GH_TOKEN and GITHUB_TOKEN with the token value, git's credential helper (HELPER, after an empty helper that resets the list), GIT_TERMINAL_PROMPT=0,
 * GH_PROMPT_DISABLED=1, GH_NO_UPDATE_NOTIFIER=1, and a commit identity of the team lead when the variable is not already set. Git mode 4 of the script
 * gives the same credential helper.
 */
export const TOKEN_NAME = "GITHUB_PERSONAL_ACCESS_TOKEN";
/** A fake token. Its value must appear in no argv and in no file that the launch writes. */
export const TOKEN = "ghp_fine_grained_7c2e9d41b8";
/** The credential helper of git mode 4 and of a team lead with the token: it echoes the token from GH_TOKEN. */
export const HELPER = "!f() { echo username=x-access-token; echo password=$GH_TOKEN; }; f";
/** The commit identity that a team lead gets when its environment sets none. */
export const TEAM_LEAD_NAME = "priority-dev team lead";
export const TEAM_LEAD_EMAIL = "team-lead@priority.dev";

export type RunResult = { code: number; stdout: string; stderr: string };
export type GitArgv = (o: { vaultDir: string; names: string[]; readOnly: string[]; writable: string[]; workDir: string; args: string[] }) => string[];
export const loadGitArgv = () => exportOf<GitArgv>("../secret_sharing/team_lead_launch.ts", "gitArgv");

/**
 * Run an argv on the fake machine of `f`: its bin folder first on PATH, its HOME, the git settings that keep the host's own git configuration out,
 * and `env`. The process has no terminal, so git cannot open one to ask for a password. `input` is the standard input.
 */
export function runWith(f: SandboxFixture, argv: string[], env: Record<string, string> = {}, input = ""): Promise<RunResult> {
	const { promise, resolve } = Promise.withResolvers<RunResult>();
	const child = spawn(argv[0] as string, argv.slice(1), {
		detached: true,
		env: { PATH: `${join(f.dir, "bin")}:${process.env.PATH ?? "/usr/bin:/bin"}`, HOME: f.home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", ...env },
	});
	let stdout = "";
	let stderr = "";
	child.stdout.on("data", (chunk: Buffer) => {
		stdout += chunk.toString("utf8");
	});
	child.stderr.on("data", (chunk: Buffer) => {
		stderr += chunk.toString("utf8");
	});
	child.stdin.on("error", () => undefined);
	child.stdin.end(input);
	const timer = setTimeout(() => {
		try {
			process.kill(-(child.pid as number), "SIGKILL");
		} catch {
			// the group has already ended
		}
	}, 20_000);
	child.on("error", (error) => {
		clearTimeout(timer);
		resolve({ code: 127, stdout, stderr: String(error) });
	});
	child.on("close", (code) => {
		clearTimeout(timer);
		resolve({ code: code ?? 1, stdout, stderr });
	});
	return promise;
}

/** A program on the PATH of `f`, written in node. `source` is its body. */
export async function writeProgram(f: SandboxFixture, name: string, source: string): Promise<void> {
	const path = join(f.dir, "bin", name);
	await writeFile(path, `#!${process.execPath}\n${source}\n`);
	await chmod(path, 0o755);
}

/** The pi of a fixture becomes a shell script that runs `command` and ignores the arguments that the launch gives it. */
export async function piRunning(f: SandboxFixture, command: string): Promise<void> {
	await writeFile(f.piPath, `#!/bin/sh\nexec ${command}\n`);
	await chmod(f.piPath, 0o755);
}

/** The text of every file under `folder`, joined. A folder that does not exist gives "". */
export async function textUnder(folder: string): Promise<string> {
	const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
	const parts: string[] = [];
	for (const entry of entries) {
		const path = join(folder, entry.name);
		parts.push(entry.isDirectory() ? await textUnder(path) : await readFile(path, "utf8").catch(() => ""));
	}
	return parts.join("\n");
}
