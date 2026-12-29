import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { localGit, makeRemote, setup } from "../test_support/local_git_remote.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

// Slice 29, Two team leads, one repo: two `start` calls of the route on one repo, at the same moment. The git commands of the route run for real
// on a local bare remote. The machine's port runs the git arguments of each sandboxed argv, which follow the last secret name (repo_git.ts), with the URL
// rewrite. The machine's `open` is a fake: no program starts.

const TASK = "Fix the failing build in repo:acme/app";
const TOKEN = "GITHUB_PERSONAL_ACCESS_TOKEN";
const LAUNCH = { vaultDir: "/home/lightning/vault", modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/priority-dev-vision/.env", piPath: "/home/lightning/priority-dev-vision/pi-cli/node_modules/.bin/pi", piArgs: ["--provider", "openrouter", "--model", "some/model"] };
const SANDBOX = { readOnly: ["/home/lightning/.nvm", "/home/lightning/priority-dev-vision/pi-cli"], nvmDir: "/home/lightning/.nvm", agentTemplateDir: "/home/lightning/priority-dev-vision/team-lead-agent" };

let dir: string;
let upstream: string;
let jobs: string;
let repos: string;
let mirror: string;
let clones: number;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "two-route-"));
	({ upstream } = await makeRemote(dir));
	jobs = join(dir, "jobs");
	repos = join(dir, "repos");
	mirror = join(repos, "acme", "app.git");
	clones = 0;
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** The machine of the team lead. `test -e` checks the disk, and git runs for real: each sandboxed argv runs its git arguments, with the rewrite of the GitHub URL. It counts the clones. `cat` falls through to the fake. */
function machineOn() {
	const git = localGit(upstream);
	return fakeTeamLeadMachine(dir, {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (sessionReadOf(argv) !== undefined) return undefined;
			if (argv[0] === "test") {
				const present = await stat(argv.at(-1) ?? "").then(() => true, () => false);
				return { exitCode: present ? 0 : 1, stdout: "", stderr: "" };
			}
			const args = argv.slice(argv.lastIndexOf(TOKEN) + 1);
			if (args.includes("clone")) clones += 1;
			const result = await git(args);
			return { exitCode: result.code, stdout: result.stdout, stderr: result.stderr };
		},
		makeFolder: async (path) => {
			await mkdir(path, { recursive: true });
		},
	});
}

/** A route with the jobs root, the sandbox, and a repos setting. Its folders are real, so git makes each work folder on disk. */
async function build() {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	return createRpcTeamLeadRoute({
		machine: machineOn(),
		sessionDir: join(dir, "sessions"),
		jobsRoot: jobs,
		launch: { ...LAUNCH, sandbox: SANDBOX },
		repos: { reposRoot: repos },
	} as unknown as Parameters<typeof createRpcTeamLeadRoute>[0]);
}

describe("two team leads that start on one repo at the same moment", () => {
	it("give two work folders under the jobs root, one mirror, and a worktree on each team lead's branch", async () => {
		const route = await build();
		const results = await Promise.allSettled([route.start(TASK), route.start(TASK)]);
		expect(results.map((result) => result.status), "both starts succeed").toEqual(["fulfilled", "fulfilled"]);
		const childIds = results.flatMap((result) => (result.status === "fulfilled" ? [result.value.childId] : []));
		expect(childIds, "two team leads started").toHaveLength(2);
		const [workA, workB] = childIds.map((childId) => join(jobs, childId, "work"));
		expect(workB, "the two work folders differ").not.toBe(workA);
		expect(await stat(workA).then(() => true, () => false), "work folder A is made").toBe(true);
		expect(await stat(workB).then(() => true, () => false), "work folder B is made").toBe(true);
		expect(await setup(["-C", workA as string, "rev-parse", "--abbrev-ref", "HEAD"])).toBe(`pl/${childIds[0]}`);
		expect(await setup(["-C", workB as string, "rev-parse", "--abbrev-ref", "HEAD"])).toBe(`pl/${childIds[1]}`);
		expect(clones, "one clone of the mirror").toBe(1);
		const branches = (await setup(["-C", mirror, "worktree", "list", "--porcelain"])).split("\n").filter((line) => line.startsWith("branch "));
		expect(branches.sort()).toEqual([`branch refs/heads/pl/${childIds[0]}`, `branch refs/heads/pl/${childIds[1]}`].sort());
	});
});
