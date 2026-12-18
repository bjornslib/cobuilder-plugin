import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type { GitResult, GitRun } from "./repo_workspace_modules.ts";

// Real git for the repo_workspace tests. A local bare remote stands for GitHub: the environment of each git command rewrites
// `https://github.com/acme/app.git` to that remote. The production code sets no rewrite.

const execFileAsync = promisify(execFile);
export const UPSTREAM = "https://github.com/acme/app.git";
const IDENTITY = { GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.test", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.test" };

/** Run one argv and give its code and output, as a GitRun does. */
export async function capture(argv: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<GitResult> {
	try {
		const { stdout, stderr } = await execFileAsync(argv[0] as string, argv.slice(1), { cwd: o.cwd, env: o.env, encoding: "utf8" });
		return { code: 0, stdout, stderr };
	} catch (error) {
		const failed = error as { code?: unknown; stdout?: string; stderr?: string };
		return { code: typeof failed.code === "number" ? failed.code : 1, stdout: failed.stdout ?? "", stderr: failed.stderr ?? "" };
	}
}

/** Run real git for the setup and the checks of a test, and give its trimmed output. It throws when git fails. */
export async function setup(args: string[]): Promise<string> {
	const { stdout } = await execFileAsync("git", args, { env: { ...process.env, ...IDENTITY }, encoding: "utf8" });
	return stdout.trim();
}

/** A GitRun over real git: each command rewrites `https://github.com/acme/app.git` to `upstream`, by its environment only. */
export function localGit(upstream: string): GitRun {
	const rewrite = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${pathToFileURL(upstream).href}.insteadOf`, GIT_CONFIG_VALUE_0: UPSTREAM };
	return (args, o) => capture(["git", ...args], { cwd: o?.cwd, env: { ...process.env, ...IDENTITY, ...rewrite } });
}

/** A seed repository with one commit on `main`, and a bare copy of it as the upstream. Give both paths. */
export async function makeRemote(dir: string): Promise<{ seed: string; upstream: string }> {
	const seed = join(dir, "seed");
	const upstream = join(dir, "upstream.git");
	await setup(["init", "-q", "-b", "main", seed]);
	await writeFile(join(seed, "README.md"), "the upstream readme\n");
	await setup(["-C", seed, "add", "README.md"]);
	await setup(["-C", seed, "commit", "-q", "-m", "first"]);
	await setup(["clone", "-q", "--bare", seed, upstream]);
	return { seed, upstream };
}

/** Write one file in the repository at `dir`, and commit it there. Give the new head. */
export async function commitFile(dir: string, file: string, text: string): Promise<string> {
	await writeFile(join(dir, file), text);
	await setup(["-C", dir, "add", file]);
	await setup(["-C", dir, "commit", "-q", "-m", `add ${file}`]);
	return setup(["-C", dir, "rev-parse", "HEAD"]);
}
