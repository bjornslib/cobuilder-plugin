import { posix } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEnv, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { loadSandboxedTeamLeadArgv } from "../test_support/team_lead_sandbox_modules.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { VAULT_DIR } from "../test_support/secret_sharing_modules.ts";

// Slice 26: each team lead has its own folders, and no team lead sees those of another. The route gives each one <jobsRoot>/<childId>/work (its workspace and
// its cwd) and <jobsRoot>/<childId>/session (its session file and its agent copy), and the remote env creates both before the process starts.
// pi-env `openProcess` is a fake: no program starts.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

const JOBS = "/teamspace/studios/this_studio/priority-dev-vision/jobs";
const SESSION_DIR = "/tmp/priority-dev/sessions";
const SANDBOX = { readOnly: ["/home/lightning/.nvm", "/home/lightning/priority-dev-vision/pi-cli"], nvmDir: "/home/lightning/.nvm", agentTemplateDir: "/home/lightning/priority-dev-vision/team-lead-agent" };
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/priority-dev-vision/.env", piPath: "/home/lightning/priority-dev-vision/pi-cli/node_modules/.bin/pi", piArgs: ["--provider", "openrouter", "--model", "some/model"] };

type Created = { path: string; options: unknown; openedBefore: number };
let created: Created[];

beforeEach(() => {
	resetOpened();
	created = [];
});

/** A fake pi-env that records each createDir with the number of processes that were open at that time. */
async function makeRoute(extra: Record<string, unknown> = {}) {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	const { env: bare } = fakeEnv("/work/box");
	const env = {
		...bare,
		createDir: async (path: string, options: unknown) => {
			created.push({ path, options, openedBefore: opened.calls.length });
		},
	};
	return { route: createRpcTeamLeadRoute({ env, sessionDir: SESSION_DIR, leafId: async () => "leaf-1", ...extra } as unknown as Parameters<typeof createRpcTeamLeadRoute>[0]), env };
}

const workOf = (childId: string) => `${JOBS}/${childId}/work`;
const sessionFolderOf = (childId: string) => `${JOBS}/${childId}/session`;

describe("a route with a jobs root", () => {
	it("starts a team lead with its work folder as its cwd and its session file in its own session folder", async () => {
		const { route } = await makeRoute({ jobsRoot: JOBS });
		const { childId, sessionFile } = await route.start("Make the reader tests pass.");
		expect(opened.calls[0]?.options.cwd).toBe(workOf(childId));
		expect(posix.dirname(sessionFile)).toBe(sessionFolderOf(childId));
		expect(sessionFile.endsWith(".jsonl")).toBe(true);
	});

	it("creates both folders on the machine of the team lead, recursively, before the process starts", async () => {
		const { route } = await makeRoute({ jobsRoot: JOBS });
		const { childId } = await route.start("Make the reader tests pass.");
		const paths = created.map((call) => call.path);
		expect(paths).toContain(workOf(childId));
		expect(paths).toContain(sessionFolderOf(childId));
		for (const call of created) {
			expect(call.options).toMatchObject({ recursive: true });
			expect(call.openedBefore, `${call.path} exists before the process starts`).toBe(0);
		}
	});

	it("gives two team leads different work folders and different session files, and neither lies in the folder of the other", async () => {
		const { route } = await makeRoute({ jobsRoot: JOBS });
		const first = await route.start("Make the reader tests pass.");
		const second = await route.start("Write the deploy notes.");
		expect(workOf(first.childId)).not.toBe(workOf(second.childId));
		expect(first.sessionFile).not.toBe(second.sessionFile);
		expect(opened.calls.map((call) => call.options.cwd)).toEqual([workOf(first.childId), workOf(second.childId)]);
		expect(first.sessionFile.startsWith(`${JOBS}/${second.childId}/`)).toBe(false);
		expect(second.sessionFile.startsWith(`${JOBS}/${first.childId}/`)).toBe(false);
	});

	it("restarts a team lead in the same work folder and on the same session file", async () => {
		const { route } = await makeRoute({ jobsRoot: JOBS });
		const { childId } = await route.start("Make the reader tests pass.");
		await route.restart(childId);
		expect(opened.calls).toHaveLength(2);
		expect(opened.calls[1]?.options.cwd).toBe(workOf(childId));
	});
});

describe("a route with a jobs root and a sandbox", () => {
	it("starts each team lead with teamLeadArgv and its own work folder", async () => {
		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		const { route } = await makeRoute({ jobsRoot: JOBS, launch: { ...LAUNCH, sandbox: SANDBOX } });
		const { childId, sessionFile } = await route.start("Deploy the site with secret:API_TOKEN.");
		const argv = opened.calls[0]?.options.argv ?? [];
		expect(argv).toEqual(teamLeadArgv({ ...LAUNCH, sandbox: SANDBOX, names: ["API_TOKEN"], sessionFile, workDir: workOf(childId) }));
		expect(argv.join("\n"), "the argv names the work folder").toContain(workOf(childId));
	});

	it("gives the argv of a team lead no folder of another team lead", async () => {
		const { route } = await makeRoute({ jobsRoot: JOBS, launch: { ...LAUNCH, sandbox: SANDBOX } });
		const first = await route.start("Make the reader tests pass.");
		const second = await route.start("Write the deploy notes.");
		const [one, two] = opened.calls.map((call) => (call.options.argv ?? []).join("\n"));
		expect(one).toContain(workOf(first.childId));
		expect(two).toContain(workOf(second.childId));
		expect(one).not.toContain(second.childId);
		expect(two).not.toContain(first.childId);
	});

	it("restarts a team lead with the argv that it started with", async () => {
		const { route } = await makeRoute({ jobsRoot: JOBS, launch: { ...LAUNCH, sandbox: SANDBOX } });
		const { childId } = await route.start("Deploy with secret:API_TOKEN.");
		await route.restart(childId);
		expect(opened.calls[1]?.options.argv).toEqual(opened.calls[0]?.options.argv);
		expect((opened.calls[1]?.options.argv ?? []).join("\n")).toContain(workOf(childId));
	});
});

describe("a route with no jobs root", () => {
	it("starts as before: the cwd of the env, the session folder of the route, and no folder created", async () => {
		const { route } = await makeRoute();
		const { sessionFile } = await route.start("Make the reader tests pass.");
		expect(opened.calls[0]?.options.cwd).toBe("/work/box");
		expect(posix.dirname(sessionFile)).toBe(SESSION_DIR);
		expect(created).toEqual([]);
	});
});
