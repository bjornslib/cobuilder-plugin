import { beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

// Slice 27, A job starts from a repo: a goal that names `repo:owner/name` gets the shared mirror of that repo, and a worktree on `pl/<childId>`
// in its work folder. The git commands run as the sandboxed argv of repoGitArgv, through a fake machine, before pi starts. The machine's `open`
// is a fake: no program starts.

const JOBS = "/teamspace/studios/this_studio/priority-dev-vision/jobs";
const REPOS = "/teamspace/studios/this_studio/priority-dev-vision/repos";
const MIRROR = `${REPOS}/acme/app.git`;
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

/** The machine of the team lead. A `test -e` answers from `existing` and is no event. A clone makes the mirror, `symbolic-ref` names the default branch `main`, and a clone with another code fails. */
function machineWith(clone: { exitCode: number; stderr: string } = { exitCode: 0, stderr: "" }): TeamLeadMachine {
	return fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (sessionReadOf(argv) !== undefined) return undefined;
			if (argv[0] === "test") return { exitCode: existing.has(argv.at(-1) ?? "") ? 0 : 1, stdout: "", stderr: "" };
			events.push({ kind: "git", argv: [...argv], processesOpened: opened.calls.length });
			if (argv.includes("clone")) {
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
	it("clones the mirror, fetches it, and adds the worktree before the team lead process starts", async () => {
		const route = await build();
		await route.start(TASK);
		const at = (word: string) => events.findIndex((event) => event.kind === "git" && event.argv.includes(word));
		expect(at("clone")).toBeGreaterThanOrEqual(0);
		expect(at("clone")).toBeLessThan(at("fetch"));
		expect(at("fetch")).toBeLessThan(at("worktree"));
		expect(gitCalls().every((event) => event.processesOpened === 0), "git runs before pi starts").toBe(true);
		expect(opened.calls).toHaveLength(1);
	});

	it("adds the worktree on pl/<childId> from origin/main, in the work folder that the route made first", async () => {
		const route = await build();
		const { childId } = await route.start(TASK);
		const work = `${JOBS}/${childId}/work`;
		const [worktree] = gitWith("worktree");
		expect(worktree?.argv).toEqual(expect.arrayContaining(["-b", `pl/${childId}`, work]));
		expect(worktree?.argv.at(-1)).toBe("origin/main");
		const made = events.findIndex((event) => event.kind === "mkdir" && event.path === work);
		expect(made, "the work folder is made").toBeGreaterThanOrEqual(0);
		expect(made).toBeLessThan(events.indexOf(worktree as Event));
	});

	it("runs each git command inside the sandbox, with the git arguments last", async () => {
		const route = await build();
		await route.start(TASK);
		const [clone] = gitWith("clone");
		expect(clone?.argv.slice(0, 2)).toEqual(["bash", "-c"]);
		expect(clone?.argv.slice(-4)).toEqual(["clone", "--bare", UPSTREAM, MIRROR]);
	});

	it("starts the team lead in the sandbox with the mirror writable, and the token by name, with no secret line in the goal", async () => {
		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		const route = await build();
		const { childId, sessionFile } = await route.start(TASK);
		expect(opened.calls[0]?.options.argv).toEqual(teamLeadArgv({ ...LAUNCH, sandbox: { ...SANDBOX, writable: [MIRROR] }, names: ["GITHUB_PERSONAL_ACCESS_TOKEN"], sessionFile, workDir: `${JOBS}/${childId}/work` }));
	});

	it("adds the token after the secrets that the task names", async () => {
		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		const route = await build();
		const { childId, sessionFile } = await route.start("Deploy with secret:API_TOKEN in repo:acme/app");
		expect(opened.calls[0]?.options.argv).toEqual(teamLeadArgv({ ...LAUNCH, sandbox: { ...SANDBOX, writable: [MIRROR] }, names: ["API_TOKEN", "GITHUB_PERSONAL_ACCESS_TOKEN"], sessionFile, workDir: `${JOBS}/${childId}/work` }));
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
		expect(gitWith("clone")).toHaveLength(1);
		expect(gitWith("fetch")).toHaveLength(2);
		const branches = gitWith("worktree").map((event) => event.argv[event.argv.indexOf("-b") + 1]);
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
