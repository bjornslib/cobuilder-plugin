import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEnv, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { loadTeamLeadArgv, VAULT_DIR } from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name: the route starts each team lead with teamLeadArgv when it has a `launch` setting. pi-env `openProcess` is a fake: no program starts.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

const SESSION_DIR = "/tmp/priority-dev/sessions";
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/priority-dev-vision/.env", piPath: "/home/lightning/priority-dev-vision/pi-cli/node_modules/.bin/pi", piArgs: ["--provider", "openrouter", "--model", "some/model"] };

beforeEach(() => {
	resetOpened();
});

async function makeRoute(launch: typeof LAUNCH | undefined = LAUNCH) {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	const { env } = fakeEnv("/work/box");
	return createRpcTeamLeadRoute({ env, sessionDir: SESSION_DIR, leafId: async () => "leaf-1", ...(launch === undefined ? {} : { launch }) } as Parameters<typeof createRpcTeamLeadRoute>[0]);
}

const argvOf = (index: number) => opened.calls[index]?.options.argv;

describe("a route with a launch setting", () => {
	it("starts a team lead with the argv of teamLeadArgv for the secrets that its task names", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const route = await makeRoute();
		const { sessionFile } = await route.start("Deploy the site with secret:API_TOKEN and secret:DB_PASSWORD.");
		expect(argvOf(0)).toEqual(teamLeadArgv({ ...LAUNCH, names: ["API_TOKEN", "DB_PASSWORD"], sessionFile }));
	});

	it("starts a team lead with the model key only when its task names no secret", async () => {
		const teamLeadArgv = await loadTeamLeadArgv();
		const route = await makeRoute();
		const { sessionFile } = await route.start("Make the reader tests pass.");
		expect(argvOf(0)).toEqual(teamLeadArgv({ ...LAUNCH, names: [], sessionFile }));
	});

	it("restarts a team lead with the same secrets that it started with", async () => {
		const route = await makeRoute();
		const { childId } = await route.start("Deploy with secret:API_TOKEN.");
		await route.restart(childId);
		expect(opened.calls).toHaveLength(2);
		expect(argvOf(0)?.[0]).toBe("bash");
		expect(argvOf(1)).toEqual(argvOf(0));
	});

	it("puts no vault value in the argv: the argv names the secret, never its value", async () => {
		const route = await makeRoute();
		await route.start("Deploy with secret:API_TOKEN.");
		const text = (argvOf(0) ?? []).join("\n");
		expect(text).toContain("API_TOKEN");
		expect(argvOf(0)?.[0]).toBe("bash");
	});
});

describe("a route with no launch setting", () => {
	it("starts pi as before", async () => {
		const route = await makeRoute(undefined);
		const { sessionFile } = await route.start("Deploy with secret:API_TOKEN.");
		expect(argvOf(0)).toEqual(["pi", "--mode", "rpc", "--session", sessionFile]);
	});
});
