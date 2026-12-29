import { beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { loadSandboxedInspectorArgv, loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

// Slice 27, A job starts from a repo, and openrig-borrowings slice 8: a goal that names `repo:owner/name` gets the host's mirror of that repo, and its
// own clone on `pl/<childId>` in its work folder. No team lead argv names the mirror. The git commands run as the sandboxed argv of repoGitArgv, through a fake machine, before pi starts. The machine's `open`
// is a fake: no program starts.

const JOBS = "/teamspace/studios/this_studio/priority-dev-vision/jobs";
const REPOS = "/teamspace/studios/this_studio/priority-dev-vision/repos";
const MIRROR = `${REPOS}/.host/acme/app.git`;
const TOKEN_NAME = "GITHUB_PERSONAL_ACCESS_TOKEN";
const UPSTREAM = "https://github.com/acme/app.git";
const TASK = "Fix the failing build in repo:acme/app";
const SESSION_DIR = "/tmp/priority-dev/sessions";
const SANDBOX = { readOnly: ["/home/lightning/.nvm", "/home/lightning/priority-dev-vision/pi-cli"], nvmDir: "/home/lightning/.nvm", agentTemplateDir: "/home/lightning/priority-dev-vision/team-lead-agent" };
const LAUNCH = { vaultDir: "/home/lightning/vault", modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/priority-dev-vision/.env", piPath: "/home/lightning/priority-dev-vision/pi-cli/node_modules/.bin/pi", piArgs: ["--provider", "openrouter", "--model", "some/model"] };

/** What the route did on the machine of the team lead, in order: a folder made, or one git command run, with the number of processes open then. */
type Event = { kind: "mkdir"; path: string } | { kind: "git"; argv: string[]; processesOpened: number };
let events: Event[];
let existing: Set<string>;

beforeEach(() => {
	resetOpened();
	events = [];
	existing = new Set();
});

/** The machine of the team lead. A `test -e` answers from `existing` and is no event. A bare clone makes the mirror and gives the code of `clone`, and `symbolic-ref` names the default branch `main`. */
function machineWith(clone: { exitCode: number; stderr: string } = { exitCode: 0, stderr: "" }): TeamLeadMachine {
	return fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (sessionReadOf(argv) !== undefined || argv.includes("--list-models") || argv.includes("kill-marked")) return undefined;
			if (argv[0] === "test") return { exitCode: existing.has(argv.at(-1) ?? "") ? 0 : 1, stdout: "", stderr: "" };
			events.push({ kind: "git", argv: [...argv], processesOpened: opened.calls.length });
			if (argv.includes("clone") && argv.includes("--bare")) {
				if (clone.exitCode === 0) existing.add(MIRROR);
				return { exitCode: clone.exitCode, stdout: "", stderr: clone.stderr };
			}
			if (argv.includes("symbolic-ref")) return { exitCode: 0, stdout: "main\n", stderr: "" };
			return { exitCode: 0, stdout: "", stderr: "" };
		},
		makeFolder: async (path) => {
			events.push({ kind: "mkdir", path });
		},
	});
}
const gitCalls = () => events.filter((event): event is Extract<Event, { kind: "git" }> => event.kind === "git");
const gitWith = (word: string) => gitCalls().filter((event) => event.argv.includes(word));

/** A route with the jobs root, the sandbox, and a repos setting, unless `options` replaces one of them. `clone` is the answer of the clone. */
async function build(options: Record<string, unknown> = {}, clone?: { exitCode: number; stderr: string }) {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	return createRpcTeamLeadRoute({
		machine: machineWith(clone),
		sessionDir: SESSION_DIR,
		jobsRoot: JOBS,
		launch: { ...LAUNCH, sandbox: SANDBOX },
		repos: { reposRoot: REPOS },
		...options,
	} as unknown as Parameters<typeof createRpcTeamLeadRoute>[0]);
}

describe("a goal that names a repo", () => {
	it("clones the mirror, fetches it, and makes the job's own clone before the team lead process starts", async () => {
		const route = await build();
		await route.start(TASK);
		const at = (word: string) => events.findIndex((event) => event.kind === "git" && event.argv.includes(word));
		expect(at("--bare")).toBeGreaterThanOrEqual(0);
		expect(at("--bare")).toBeLessThan(at("--prune"));
		expect(at("--prune")).toBeLessThan(at("--no-hardlinks"));
		const jobFetch = gitWith("fetch").at(-1);
		expect(jobFetch?.argv.slice(-4), "the job's fetch prunes the heads that the remote deleted").toEqual(["fetch", "--prune", MIRROR, "+refs/remotes/origin/*:refs/remotes/origin/*"]);
		expect(at("--no-hardlinks")).toBeLessThan(at("checkout"));
		expect(gitWith("worktree"), "no worktree of the mirror").toEqual([]);
		expect(gitCalls().every((event) => event.processesOpened === 0), "git runs before pi starts").toBe(true);
		expect(opened.calls).toHaveLength(1);
	});

	it("clones into the work folder that the route made first, and checks out pl/<childId> from origin/main", async () => {
		const route = await build();
		const { childId } = await route.start(TASK);
		const work = `${JOBS}/${childId}/work`;
		const [clone] = gitWith("--no-hardlinks");
		expect(clone?.argv.slice(-2)).toEqual([MIRROR, work]);
		const [checkout] = gitWith("checkout");
		expect(checkout?.argv).toEqual(expect.arrayContaining(["-b", `pl/${childId}`]));
		expect(checkout?.argv.at(-1)).toBe("origin/main");
		const made = events.findIndex((event) => event.kind === "mkdir" && event.path === work);
		expect(made, "the work folder is made").toBeGreaterThanOrEqual(0);
		expect(made).toBeLessThan(events.indexOf(clone as Event));
	});

	it("names the token for each mirror command, and for no command of the job's clone", async () => {
		const route = await build();
		await route.start(TASK);
		const calls = gitCalls();
		const first = calls.findIndex((event) => event.argv.includes("--no-hardlinks"));
		expect(first, "the job's clone ran").toBeGreaterThan(0);
		for (const event of calls.slice(0, first)) expect(event.argv, event.argv.slice(-4).join(" ")).toContain(TOKEN_NAME);
		for (const event of calls.slice(first)) expect(event.argv, event.argv.slice(-4).join(" ")).not.toContain(TOKEN_NAME);
	});

	it("runs each git command inside the sandbox, with the git arguments last", async () => {
		const route = await build();
		await route.start(TASK);
		const [clone] = gitWith("clone");
		expect(clone?.argv.slice(0, 2)).toEqual(["bash", "-c"]);
		expect(clone?.argv.slice(-4)).toEqual(["clone", "--bare", UPSTREAM, MIRROR]);
	});

	it("starts the team lead in the sandbox with no mirror, and the token by name, with no secret line in the goal", async () => {
		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		const route = await build();
		const started = await route.start(TASK);
		const { childId, sessionFile } = started;
		const argv = opened.calls[0]?.options.argv ?? [];
		expect([...argv].filter((part) => part.startsWith(REPOS)), "no argv element is the repos root or a path in it").toEqual([]);
		expect(argv).toContain(`${JOBS}/${childId}/work`);
		expect(argv).toEqual(teamLeadArgv({ ...LAUNCH, sandbox: SANDBOX, names: ["GITHUB_PERSONAL_ACCESS_TOKEN"], sessionFile, workDir: `${JOBS}/${childId}/work` }));
		const record: { writable?: string[] } = started;
		expect(record.writable ?? [], "the record holds no writable folder").toEqual([]);
	});

	it("gives an inspector of that job, built from the same launch setting after the start, no path of the repos root", async () => {
		const inspectorArgv = await loadSandboxedInspectorArgv();
		const launch = { ...LAUNCH, sandbox: { ...SANDBOX } };
		const route = await build({ launch });
		const { childId } = await route.start(TASK);
		const work = `${JOBS}/${childId}/work`;
		const argv = inspectorArgv(launch, ["-p", "q"], work);
		expect(argv, "the inspector reads the job's work folder").toContain(work);
		expect(argv.filter((part) => part.startsWith(REPOS))).toEqual([]);
	});

	it("adds the token after the secrets that the task names", async () => {
		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		const route = await build();
		const { childId, sessionFile } = await route.start("Deploy with secret:API_TOKEN in repo:acme/app");
		expect(opened.calls[0]?.options.argv).toEqual(teamLeadArgv({ ...LAUNCH, sandbox: SANDBOX, names: ["API_TOKEN", "GITHUB_PERSONAL_ACCESS_TOKEN"], sessionFile, workDir: `${JOBS}/${childId}/work` }));
	});

	it("restarts the team lead with the argv that it started with, and runs no git command again", async () => {
		const route = await build();
		const { childId } = await route.start(TASK);
		const before = gitCalls().length;
		await route.restart(childId);
		expect(opened.calls).toHaveLength(2);
		expect(opened.calls[1]?.options.argv).toEqual(opened.calls[0]?.options.argv);
		expect(gitCalls()).toHaveLength(before);
	});

	it("fetches a mirror that another job already has, and clones it only once", async () => {
		const route = await build();
		const first = await route.start(TASK);
		const second = await route.start(TASK);
		expect(gitWith("--bare")).toHaveLength(1);
		expect(gitWith("--prune").filter((event) => event.argv.at(-1) === "origin"), "one fetch of the mirror for each job").toHaveLength(2);
		expect(gitWith("--no-hardlinks"), "each job has its own clone").toHaveLength(2);
		const branches = gitWith("checkout").map((event) => event.argv[event.argv.indexOf("-b") + 1]);
		expect(branches).toEqual([`pl/${first.childId}`, `pl/${second.childId}`]);
	});

	it("throws when the clone fails, names the repo, and starts no team lead", async () => {
		const route = await build({}, { exitCode: 128, stderr: "fatal: repository not found" });
		await expect(route.start(TASK)).rejects.toThrow(/acme\/app/);
		expect(opened.calls).toHaveLength(0);
	});
});

describe("a goal with no repo", () => {
	it("starts as before: no git command, the work folder as its cwd, and no token", async () => {
		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		const route = await build();
		const { childId, sessionFile } = await route.start("Make the reader tests pass.");
		expect(gitCalls()).toEqual([]);
		expect(opened.calls[0]?.options.argv).toEqual(teamLeadArgv({ ...LAUNCH, sandbox: SANDBOX, names: [], sessionFile, workDir: `${JOBS}/${childId}/work` }));
	});

	it("gives no token to a job with no repo, when its goal names another secret", async () => {
		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		const route = await build();
		const { childId, sessionFile } = await route.start("Deploy with secret:API_TOKEN.");
		expect(opened.calls[0]?.options.argv).toEqual(teamLeadArgv({ ...LAUNCH, sandbox: SANDBOX, names: ["API_TOKEN"], sessionFile, workDir: `${JOBS}/${childId}/work` }));
	});

	it("does not clone or add a worktree when the host has no repos setting, even for a goal that names a repo", async () => {
		const route = await build({ repos: undefined });
		await route.start(TASK);
		expect(gitCalls()).toEqual([]);
		expect(opened.calls).toHaveLength(1);
	});
});

describe("the repos setting of the route", () => {
	it("refuses a repos setting without a sandbox: git runs only inside one", async () => {
		await expect(build({ launch: LAUNCH })).rejects.toThrow();
	});
});
