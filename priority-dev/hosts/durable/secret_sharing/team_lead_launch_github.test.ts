import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HELPER, loadGitArgv, runWith, TEAM_LEAD_EMAIL, TEAM_LEAD_NAME, TOKEN, TOKEN_NAME, textUnder, writeProgram } from "../test_support/github_launch_fixture.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";

// Slice 28, Team leads push and open pull requests: the sandboxed launch of a team lead whose secret names include GITHUB_PERSONAL_ACCESS_TOKEN.
// The tests run the real script with a real bash, a fake `bwrap` that applies --setenv and runs the command with no isolation, and a fake `pi` that
// records its environment. They check the effect: the variables that git and gh see, and that the token value reaches no argv and no file the launch writes.

// A launch runs bash, a fake bwrap, and pi: on a loaded machine one launch takes seconds, so each test gets the long limit that the slow tests of the host use.
const LAUNCH = { timeout: 40_000 };

let f: SandboxFixture;

beforeEach(async () => {
	f = await openSandboxFixture();
	await writeFile(join(f.vaultDir, TOKEN_NAME), `${TOKEN}\n`, { mode: 0o600 });
});

afterEach(async () => {
	await f.close();
});

const teamLeadArgv = async (names: string[]) => (await loadSandboxedTeamLeadArgv())({ ...f.sandboxedLaunchOptions, names, sessionFile: f.sessionFile, workDir: f.workDir });

/** The environment that the pi of the team lead saw, after one run of its launch with `names`. */
async function envOf(names: string[], env: Record<string, string> = {}): Promise<Record<string, string>> {
	await runWith(f, await teamLeadArgv(names), env);
	const seen = await f.seen();
	expect(seen, "pi ran").not.toBeNull();
	return seen?.env ?? {};
}

const GIT_AND_GH_VARIABLES = [
	"GIT_CONFIG_COUNT",
	"GIT_CONFIG_KEY_0",
	"GIT_CONFIG_VALUE_0",
	"GIT_CONFIG_KEY_1",
	"GIT_CONFIG_VALUE_1",
	"GIT_TERMINAL_PROMPT",
	"GH_PROMPT_DISABLED",
	"GH_NO_UPDATE_NOTIFIER",
	"GIT_AUTHOR_NAME",
	"GIT_AUTHOR_EMAIL",
	"GIT_COMMITTER_NAME",
	"GIT_COMMITTER_EMAIL",
	"GH_TOKEN",
	"GITHUB_TOKEN",
];

describe("a team lead whose names include the token", LAUNCH, () => {
	it("gets git's credential helper: an empty helper that resets the list, then the helper that echoes the token from GH_TOKEN", async () => {
		const env = await envOf([TOKEN_NAME]);
		expect(env.GIT_CONFIG_COUNT).toBe("2");
		expect(env.GIT_CONFIG_KEY_0).toBe("credential.helper");
		expect(env.GIT_CONFIG_VALUE_0).toBe("");
		expect(env.GIT_CONFIG_KEY_1).toBe("credential.helper");
		expect(env.GIT_CONFIG_VALUE_1).toBe(HELPER);
	});

	it("gets the token as GH_TOKEN and as GITHUB_TOKEN, and keeps the named variable", async () => {
		const env = await envOf([TOKEN_NAME]);
		expect(env.GH_TOKEN).toBe(TOKEN);
		expect(env.GITHUB_TOKEN).toBe(TOKEN);
		expect(env.GITHUB_PERSONAL_ACCESS_TOKEN).toBe(TOKEN);
	});

	it("gets git's prompt and gh's prompts and update notice turned off", async () => {
		const env = await envOf([TOKEN_NAME]);
		expect(env.GIT_TERMINAL_PROMPT).toBe("0");
		expect(env.GH_PROMPT_DISABLED).toBe("1");
		expect(env.GH_NO_UPDATE_NOTIFIER).toBe("1");
	});

	it("gets the commit identity of the team lead, as author and as committer, when the environment sets none", async () => {
		const env = await envOf([TOKEN_NAME]);
		expect(env.GIT_AUTHOR_NAME).toBe(TEAM_LEAD_NAME);
		expect(env.GIT_COMMITTER_NAME).toBe(TEAM_LEAD_NAME);
		expect(env.GIT_AUTHOR_EMAIL).toBe(TEAM_LEAD_EMAIL);
		expect(env.GIT_COMMITTER_EMAIL).toBe(TEAM_LEAD_EMAIL);
	});

	it("keeps a commit identity that the environment already sets, and gives the team lead's identity for each variable that it does not set", async () => {
		const env = await envOf([TOKEN_NAME], { GIT_AUTHOR_NAME: "Bjorn Lee", GIT_AUTHOR_EMAIL: "bjorn@example.test" });
		expect(env.GIT_AUTHOR_NAME).toBe("Bjorn Lee");
		expect(env.GIT_AUTHOR_EMAIL).toBe("bjorn@example.test");
		expect(env.GIT_COMMITTER_NAME).toBe(TEAM_LEAD_NAME);
		expect(env.GIT_COMMITTER_EMAIL).toBe(TEAM_LEAD_EMAIL);
	});

	it("gets the credential helper of git in mode 4 of the script, with the same settings: one definition, not a copy", async () => {
		const gitEnvFile = join(f.dir, "git-env.json");
		await writeProgram(f, "git", `require("node:fs").writeFileSync(${JSON.stringify(gitEnvFile)}, JSON.stringify(process.env));`);
		const gitArgv = await loadGitArgv();
		await runWith(f, gitArgv({ vaultDir: f.vaultDir, names: [TOKEN_NAME], readOnly: [], writable: [], workDir: f.workDir, args: ["status"] }));
		const gitEnv = JSON.parse(await readFile(gitEnvFile, "utf8")) as Record<string, string>;
		const env = await envOf([TOKEN_NAME]);
		for (const key of ["GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0", "GIT_CONFIG_KEY_1", "GIT_CONFIG_VALUE_1", "GIT_TERMINAL_PROMPT"]) {
			expect(env[key], key).toBe(gitEnv[key]);
		}
	});
});

describe("a team lead whose names do not include the token", LAUNCH, () => {
	it("gets none of the git and gh variables, and no GH_TOKEN and no GITHUB_TOKEN", async () => {
		const env = await envOf(["SECRET_A"]);
		expect(env.SECRET_A).toBeDefined();
		for (const key of GIT_AND_GH_VARIABLES) expect(env[key], key).toBeUndefined();
	});
});

describe("the token value in the argv and the files of the launch", LAUNCH, () => {
	it("is in no argv element of the launch, and in no argv that bwrap runs", async () => {
		const argv = await teamLeadArgv([TOKEN_NAME]);
		await runWith(f, argv);
		expect(argv.join("\n")).not.toContain(TOKEN);
		expect(JSON.stringify(await f.bwrapCalls())).not.toContain(TOKEN);
	});

	it("is in no file that the launch writes: the copy of the agent folder, the session folder, and the work folder", async () => {
		await runWith(f, await teamLeadArgv([TOKEN_NAME]));
		const agentDir = join(f.sessionDir, "team-lead-1.agent");
		expect(await textUnder(agentDir), "the agent folder was written").toContain("pi-subagents");
		expect(await textUnder(f.workDir), "the work folder was read").toContain("the workspace");
		expect(await textUnder(join(f.dir, "jobs"))).not.toContain(TOKEN);
	});
});
