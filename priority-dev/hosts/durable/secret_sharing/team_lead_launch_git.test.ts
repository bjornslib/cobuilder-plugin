import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { piRunning, runWith, TOKEN, TOKEN_NAME, writeProgram } from "../test_support/github_launch_fixture.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";

// Slice 28, Team leads push and open pull requests: real git and a fake gh, run through the sandboxed launch of a team lead. The pi of the fixture is a
// shell script that runs one program (git or gh) and ignores pi's arguments. The launch is the real script, with a fake `bwrap` that runs the command with no
// isolation. The tests see what git and gh see: the credential helper answers, and gh's argv and environment.

const CREDENTIAL_REQUEST = "protocol=https\nhost=github.com\n\n";
const GH_CALLS = "gh-calls.jsonl";

// A launch runs bash, a fake bwrap, and git or gh: on a loaded machine one launch takes seconds, so each test gets the long limit that the slow tests of the host use.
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

describe("git in the sandbox of a team lead that holds the token, with real git", LAUNCH, () => {
	it("answers a credential request with the token as the password and x-access-token as the user", async () => {
		await piRunning(f, "git credential fill");
		const run = await runWith(f, await teamLeadArgv([TOKEN_NAME]), {}, CREDENTIAL_REQUEST);
		expect(run.stdout).toContain("username=x-access-token");
		expect(run.stdout).toContain(`password=${TOKEN}`);
	});

	it("gives no password to a team lead that holds no token, and does not ask for one", async () => {
		await piRunning(f, "git credential fill");
		const run = await runWith(f, await teamLeadArgv(["SECRET_A"]), { GIT_TERMINAL_PROMPT: "0" }, CREDENTIAL_REQUEST);
		expect(run.stdout).not.toContain("password=");
	});
});

describe("gh in the sandbox of a team lead that holds the token", LAUNCH, () => {
	it("sees the token as GH_TOKEN and as GITHUB_TOKEN, and its argv holds no token", async () => {
		const calls = join(f.dir, GH_CALLS);
		await writeProgram(f, "gh", `require("node:fs").appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ argv: process.argv.slice(2), GH_TOKEN: process.env.GH_TOKEN ?? null, GITHUB_TOKEN: process.env.GITHUB_TOKEN ?? null }) + "\\n");`);
		await piRunning(f, "gh pr create --repo o/r --head pl/x --title t --body b");
		await runWith(f, await teamLeadArgv([TOKEN_NAME]));
		const lines = (await readFile(calls, "utf8")).split("\n").filter((line) => line !== "");
		expect(lines).toHaveLength(1);
		const call = JSON.parse(lines[0] as string) as { argv: string[]; GH_TOKEN: string | null; GITHUB_TOKEN: string | null };
		expect(call.argv).toEqual(["pr", "create", "--repo", "o/r", "--head", "pl/x", "--title", "t", "--body", "b"]);
		expect(call.GH_TOKEN).toBe(TOKEN);
		expect(call.GITHUB_TOKEN).toBe(TOKEN);
		expect(JSON.stringify(call.argv)).not.toContain(TOKEN);
	});
});
