import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { DEFAULT_INSPECTOR_MODEL, INSPECTION_ANSWER, INSPECTOR_FLAGS, inspectionProcessPort, loadInspectionArgv, type PiReply } from "../test_support/inspection_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT, toolResultTexts } from "../test_support/oversight_modules.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { loadCreateRedactor, openSecretHost, VAULT_DIR } from "../test_support/secret_sharing_modules.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { ORCHESTRATOR_INSTRUCTIONS } from "../team_lead_oversight/oversight_host.ts";

// Slice 21. The oversight host offers `inspect_workspace` { childId, question } beside `session_transcript`. The tool runs one inspector session in
// the folder of the team lead and returns one quoted <workspace-inspection-data> block.
// Openrig slice 9: that folder comes from the route (`route.workFolder(childId)`), never from the session file, which the team lead writes.

const QUESTION = "Which tests fail in reader.test.ts?";
/** The job folder that the route names. */
const FOLDER = "/teamspace/jobs/team-lead-1/work";
/** A folder that the header of the session file names: the team lead wrote it, and it holds the files of the host. */
const HOSTILE = "/home/lightning";
/** The cwd that `sessionTextAt` writes in its header. */
const HEADER_CWD = "/work/app";
const OPEN = (childId: string) => `<workspace-inspection-data childId="${childId}">`;
const CLOSE = "</workspace-inspection-data>";

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "workspace-inspection-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

// The steering model types the tool names of slice 10; the inspection tool is a new name, so the planned call is widened here.
const inspect = (stop: SeenStop, args: Record<string, unknown> = {}): PlannedCall => {
	const call = { name: "inspect_workspace", args: { childId: stop.childId, question: QUESTION, ...args } };
	return call as unknown as PlannedCall;
};

/** The session file with its header line replaced: what a team lead can do to its own file. */
const withHeader = (fields: Record<string, unknown>) => sessionTextAt().replace(/^[^\n]*\n/, `${JSON.stringify({ type: "session", version: 3, id: "sess-1", timestamp: "2026-12-12T09:00:00.000Z", ...fields })}\n`);

/** The fake route with a job folder for the one team lead that it starts. */
const routeWithFolder = (route: TeamLeadRoute, workFolder: (childId: string) => string | undefined = (childId) => (childId === CHILD_ID ? FOLDER : undefined)): TeamLeadRoute => ({ ...route, workFolder }) as TeamLeadRoute;

type HostSetup = { sessionText?: string; pi?: PiReply; inspectorModel?: string; workFolder?: ((childId: string) => string | undefined) | "none" };

async function openHost(plan: (stop: SeenStop) => PlannedCall, setup: HostSetup = {}) {
	const startOversightHost = await loadStartOversightHost();
	const model = steeringModel((stop) => plan(stop));
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: setup.sessionText ?? sessionTextAt() };
	const fake = inspectionProcessPort(files, setup.pi, structuredClone(STEERABLE_READ_OUTPUT));
	const route = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const options = { storeFile, model: SCRIPTED_MODEL, models: model.models, route: setup.workFolder === "none" ? route.route : routeWithFolder(route.route, setup.workFolder), ports: fake.port, notifier: notifications.notifier, now: () => 1_700_000_000_000 };
	const withInspector = setup.inspectorModel === undefined ? options : { ...options, inspectorModel: setup.inspectorModel };
	const host = await startOversightHost(withInspector);
	open.push(host.harness);
	await host.startTeamLead("Fix the reader queue");
	return { host, model, fake, route, notifications };
}

type Opened = Awaited<ReturnType<typeof openHost>>;

const firstToolResult = (o: Opened) =>
	waitUntil(
		() => toolResultTexts(o.host.harness, o.host.orchestratorId),
		(texts) => texts.length >= 1,
	).then((texts) => texts[0] ?? "");

describe("the oversight host offers inspect_workspace", () => {
	it("offers inspect_workspace beside session_transcript and steer_team_lead", async () => {
		const o = await openHost(() => undefined);
		await o.route.stop("m4");
		await waitUntil(
			async () => o.model.calls.length,
			(n) => n >= 1,
		);
		expect(o.model.calls.at(-1)?.toolNames ?? []).toEqual(expect.arrayContaining(["steer_team_lead", "session_transcript", "inspect_workspace"]));
	});

	it("names the tool in ORCHESTRATOR_INSTRUCTIONS", () => {
		expect(ORCHESTRATOR_INSTRUCTIONS).toContain("inspect_workspace");
	});
});

describe("inspect_workspace", () => {
	it("runs one inspector session in the folder of the team lead, with the default inspector model, and returns the quoted answer", async () => {
		const o = await openHost((stop) => inspect(stop));
		await o.route.stop("m4");
		const result = await firstToolResult(o);
		const runs = o.fake.piCalls();
		const argv = runs[0]?.argv ?? [];
		expect(argv.slice(0, 4)).toEqual(["bash", "-c", 'cd "$1" && shift && exec "$@"', "inspect"]);
		expect(argv[4]).toBe(FOLDER);
		// The inspector command is the end of the argv: what stands before it routes OpenRouter requests.
		expect(argv.slice(-INSPECTOR_FLAGS.length - 2, -1)).toEqual([...INSPECTOR_FLAGS, DEFAULT_INSPECTOR_MODEL]);
		expect(argv.at(-1)).toContain(QUESTION);
		expect(result).toContain(OPEN(CHILD_ID));
		expect(result).toContain(CLOSE);
		expect(result).toContain(INSPECTION_ANSWER);
	});

	it("uses the inspector model that the host option names", async () => {
		const o = await openHost((stop) => inspect(stop), { inspectorModel: "ollama/other-inspector" });
		await o.route.stop("m4");
		await firstToolResult(o);
		expect(o.fake.piCalls().map((call) => call.argv.at(-2))).toEqual(["ollama/other-inspector"]);
	});

	it("runs the inspection, and sends no steer and opens no attention item or authorization record", async () => {
		const o = await openHost((stop) => inspect(stop));
		await o.route.stop("m4");
		await firstToolResult(o);
		expect(o.fake.piCalls()).toHaveLength(1);
		expect(o.route.steered).toEqual([]);
		expect(o.notifications.sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
	});

	it("gives a stated failure block for a failed inspector session, not a throw", async () => {
		const o = await openHost((stop) => inspect(stop), { pi: { exitCode: 1, stdout: "", stderr: "model not found" } });
		await o.route.stop("m4");
		const result = await firstToolResult(o);
		expect(result).toContain(OPEN(CHILD_ID));
		expect(result).toContain(CLOSE);
		expect(result).not.toContain(INSPECTION_ANSWER);
	});

	it("gives a stated failure block for a team lead that the host did not start, and runs no inspector", async () => {
		const o = await openHost((stop) => inspect(stop, { childId: "team-lead-99" }));
		await o.route.stop("m4");
		const result = await firstToolResult(o);
		expect(result).toContain(OPEN("team-lead-99"));
		expect(result).toContain(CLOSE);
		expect(o.fake.piCalls()).toEqual([]);
	});

	it("binds the folder of the route when the team lead rewrote the header of its session file", async () => {
		const o = await openHost((stop) => inspect(stop), { sessionText: withHeader({ cwd: HOSTILE }) });
		await o.route.stop("m4");
		expect(await firstToolResult(o)).toContain(INSPECTION_ANSWER);
		const runs = o.fake.piCalls();
		expect(runs.map((call) => [call.argv[4], call.cwd])).toEqual([[FOLDER, FOLDER]]);
		expect(runs.flatMap((call) => call.argv).filter((arg) => arg.includes(HOSTILE))).toEqual([]);
		expect(o.fake.calls.filter((call) => call.argv[0] === "head")).toEqual([]);
	});

	it.each([
		["the root of the machine", () => "/"],
		["the vault folder", () => VAULT_DIR],
		["the store folder", () => dir],
		["the work folder of another job", () => "/teamspace/jobs/team-lead-2/work"],
	])("changes no bind when the team lead rewrites its session header to %s", async (_name, folder) => {
		const hostile = folder();
		const o = await openHost((stop) => inspect(stop), { sessionText: withHeader({ cwd: hostile }) });
		await o.route.stop("m4");
		expect(await firstToolResult(o)).toContain(INSPECTION_ANSWER);
		// The whole launch is that of the job folder: no part of it comes from the header.
		const expected = (await loadInspectionArgv())(QUESTION, DEFAULT_INSPECTOR_MODEL, undefined, FOLDER);
		expect(o.fake.piCalls().map((call) => ({ argv: call.argv, cwd: call.cwd }))).toEqual([{ argv: expected, cwd: FOLDER }]);
	});

	it("inspects the folder of the route when the session header names no folder", async () => {
		const o = await openHost((stop) => inspect(stop), { sessionText: withHeader({}) });
		await o.route.stop("m4");
		expect(await firstToolResult(o)).toContain(INSPECTION_ANSWER);
		expect(o.fake.piCalls().map((call) => call.argv[4])).toEqual([FOLDER]);
	});

	it.each([
		["a route that knows no folder of this team lead", () => undefined],
		["a route with no folders", "none" as const],
	])("gives a stated failure block, and runs no inspector, for %s, whatever the session header names", async (_name, workFolder) => {
		const o = await openHost((stop) => inspect(stop), { sessionText: withHeader({ cwd: HOSTILE }), workFolder });
		await o.route.stop("m4");
		const result = await firstToolResult(o);
		expect(result).toContain(OPEN(CHILD_ID));
		expect(result).toContain(CLOSE);
		expect(result).not.toContain(INSPECTION_ANSWER);
		expect(o.fake.piCalls()).toEqual([]);
	});
});

describe("inspect_workspace with a sandbox", () => {
	it("gives the sandboxed launch the folder of the route, and no folder that the session header names", async () => {
		const route = fakeRoute();
		const launch: LaunchOptions = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], piPath: "/home/lightning/pi", sandbox: { readOnly: [], nvmDir: "/home/lightning/.nvm", agentTemplateDir: "/home/lightning/team-lead-agent" } };
		const o = await openSecretHost({ storeFile, redactor: (await loadCreateRedactor())({ env: {} }), route: routeWithFolder(route.route), launch, onStop: (stop) => inspect(stop) });
		try {
			await o.host.startTeamLead("Fix the reader queue");
			await route.stop("m4");
			const [result] = await waitUntil(
				() => o.toolResults(),
				(texts) => texts.some((text) => text.includes(OPEN(CHILD_ID))),
			).then((texts) => texts.filter((text) => text.includes(OPEN(CHILD_ID))));
			expect(result).toContain(INSPECTION_ANSWER);
			const runs = o.portCalls.filter((call) => call.argv.includes("--no-session"));
			expect(runs).toHaveLength(1);
			expect(runs[0]?.argv).toContain(FOLDER);
			expect(runs[0]?.argv.filter((arg) => arg.includes(HEADER_CWD))).toEqual([]);
			expect(runs[0]?.cwd).toBe(FOLDER);
		} finally {
			await o.close();
		}
	});
});
