import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { fakeEnv } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { localGit, makeRemote, setup } from "../test_support/local_git_remote.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";

// Slice 29, Two team leads, one repo: two `start` calls of the route on one repo, at the same moment. The git commands of the route run for real
// on a local bare remote. The port runs the git arguments of each sandboxed argv, which follow the last secret name (repo_git.ts), with the URL
// rewrite. pi-env `openProcess` is a fake: no program starts.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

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

/** The machine of the team lead for git. It runs the git arguments of each sandboxed argv, with the rewrite of the GitHub URL, and counts the clones. */
function gitPort(): ProcessPort {
	const git = localGit(upstream);
	return {
		async run(argv) {
			const args = argv.slice(argv.lastIndexOf(TOKEN) + 1);
			if (args.includes("clone")) clones += 1;
			const result = await git(args);
			return { exitCode: result.code, stdout: result.stdout, stderr: result.stderr };
		},
	};
}

/** A route with the jobs root, the sandbox, and a repos setting. Its folders are real, so git makes each work folder on disk. */
async function build() {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	const { env: bare } = fakeEnv(dir);
	const env = {
		...bare,
		createDir: async (path: string) => {
			await mkdir(path, { recursive: true });
		},
	};
	return createRpcTeamLeadRoute({
		env,
		sessionDir: join(dir, "sessions"),
		leafId: async () => "leaf-1",
		jobsRoot: jobs,
		launch: { ...LAUNCH, sandbox: SANDBOX },
		repos: { reposRoot: repos, ports: gitPort(), exists: (path: string) => stat(path).then(() => true, () => false) },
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
