import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message } from "@earendil-works/pi-ai";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import type { TeamLeadRecord, TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine, modelTable } from "../test_support/fake_team_lead_machine.ts";
import { GOAL_INTRO, type GoalCall, goalModel } from "../test_support/goal_model.ts";
import { fakeRoute, loadStartOversightHost, type OversightHostOptions } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";

// Slice 7, "One description starts a team lead" (epic S3).
// Tests parseLaunchInput closed schema & normalization, and start_team_lead integration on oversight_host
// including TeamLeadRecord persistence, unknown field refusal, modelCheck refusal, and per-lead model priority in S1 provider_recovery.

type WorkspaceMode = "own" | "shared-one-writer" | "shared-multi-writer";
type AccessMode = "read-write" | "read";
type LaunchRole = {
	role: string;
	task: string;
	models?: string[];
	workspace?: WorkspaceMode;
	sharedWith?: string;
	access?: AccessMode;
	repo?: string;
};

type LaunchSpecModule = {
	parseLaunchInput(raw: unknown): LaunchRole;
};

const LAUNCH_SPEC_SPECIFIER = "./launch_spec.ts";

async function loadParseLaunchInput(): Promise<(raw: unknown) => LaunchRole> {
	// Variable specifier keeps a missing module a failing assertion rather than a collection/import crash.
	const mod = (await import(/* @vite-ignore */ LAUNCH_SPEC_SPECIFIER).catch(() => null)) as Partial<LaunchSpecModule> | null;
	expect(mod, "goal_delivery/launch_spec.ts must exist").not.toBeNull();
	expect(typeof mod!.parseLaunchInput, "launch_spec.ts must export parseLaunchInput").toBe("function");
	return mod!.parseLaunchInput!;
}

const NOW = 1_700_000_000_000;
const TIMEOUT = 30_000;

let dir: string;
let storeFile: string;
let configFile: string;
const openHarnesses: Harness[] = [];

beforeEach(async () => {
	resetOpened();
	dir = await mkdtemp(join(tmpdir(), "launch-spec-"));
	storeFile = join(dir, "store.sqlite");
	configFile = join(dir, "priority.yaml");
});

afterEach(async () => {
	for (const harness of openHarnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function toolResultsOf(harness: Harness, orchestratorId: string, toolName: string): Promise<{ text: string; isError: boolean }[]> {
	const conversation = await harness.conversation(Number(orchestratorId) as ConversationId, context);
	const messages: Message[] = (await conversation?.context(context))?.messages ?? [];
	return messages.flatMap((message) =>
		message.role === "toolResult" && message.toolName === toolName
			? [{ text: message.content.map((block) => (block.type === "text" ? block.text : "")).join(""), isError: message.isError }]
			: [],
	);
}

const waitForToolResults = (harness: Harness, orchestratorId: string, toolName: string, count: number) =>
	waitUntil(
		() => toolResultsOf(harness, orchestratorId, toolName),
		(results) => results.length >= count,
		10_000,
	);

function storedTeamLeadRecords(file: string): Record<string, TeamLeadRecord> {
	const docs = liveValues(file, ["priority.team_lead_records"]).get("priority.team_lead_records") as { leads?: Record<string, TeamLeadRecord> }[] | undefined;
	return docs?.[0]?.leads ?? {};
}

describe("parseLaunchInput closed schema & normalization", () => {
	it("accepts a full unified LaunchRole payload", async () => {
		const parseLaunchInput = await loadParseLaunchInput();
		const parsed = parseLaunchInput({
			role: "reviewer",
			task: "Review the diff for edge cases",
			models: ["provider/m1", "provider/m2"],
			workspace: "shared-one-writer",
			sharedWith: "builder",
			access: "read",
			repo: "acme/site",
		});
		expect(parsed).toEqual({
			role: "reviewer",
			task: "Review the diff for edge cases",
			models: ["provider/m1", "provider/m2"],
			workspace: "shared-one-writer",
			sharedWith: "builder",
			access: "read",
			repo: "acme/site",
		});
	});

	it("accepts minimal unified LaunchRole and defaults workspace to own and access to read-write", async () => {
		const parseLaunchInput = await loadParseLaunchInput();
		expect(parseLaunchInput({ role: "builder", task: "Implement feature" })).toEqual({
			role: "builder",
			task: "Implement feature",
			workspace: "own",
			access: "read-write",
		});
		expect(
			parseLaunchInput({
				role: "observer",
				task: "Watch shared folder",
				workspace: "shared-multi-writer",
				sharedWith: "team-lead-1",
			}),
		).toEqual({
			role: "observer",
			task: "Watch shared folder",
			workspace: "shared-multi-writer",
			sharedWith: "team-lead-1",
			access: "read-write",
		});
	});

	it("maps legacy { task, name?, repo? } backward-compatibly", async () => {
		const parseLaunchInput = await loadParseLaunchInput();
		expect(parseLaunchInput({ task: "Fix bug", name: "builder", repo: "acme/site" })).toEqual({
			role: "builder",
			task: "Fix bug",
			repo: "acme/site",
			workspace: "own",
			access: "read-write",
		});
		expect(parseLaunchInput({ task: "Fix bug" })).toEqual({
			role: "lead",
			task: "Fix bug",
			workspace: "own",
			access: "read-write",
		});
	});

	it("rejects unknown fields by name", async () => {
		const parseLaunchInput = await loadParseLaunchInput();
		expect(() => parseLaunchInput({ task: "x", priorityMode: "fast" })).toThrow(/priorityMode/);
		expect(() => parseLaunchInput({ role: "lead", task: "x", unexpectedOption: 123 })).toThrow(/unexpectedOption/);
	});

	it("rejects invalid workspace and access values", async () => {
		const parseLaunchInput = await loadParseLaunchInput();
		expect(() => parseLaunchInput({ role: "lead", task: "x", workspace: "shared" })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "x", workspace: "other" })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "x", access: "write-only" })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "x", access: "admin" })).toThrow();
	});

	it("rejects empty or non-string task, empty role, and non-object inputs", async () => {
		const parseLaunchInput = await loadParseLaunchInput();
		expect(() => parseLaunchInput(null)).toThrow();
		expect(() => parseLaunchInput("Fix bug")).toThrow();
		expect(() => parseLaunchInput([])).toThrow();
		expect(() => parseLaunchInput({ role: "lead" })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "" })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "   " })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: 42 })).toThrow();
		expect(() => parseLaunchInput({ role: "", task: "Fix bug" })).toThrow();
	});

	it("rejects empty or invalid models entries (must be provider/modelId strings)", async () => {
		const parseLaunchInput = await loadParseLaunchInput();
		expect(() => parseLaunchInput({ role: "lead", task: "x", models: "provider/m1" })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "x", models: [""] })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "x", models: ["no-slash"] })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "x", models: ["provider/"] })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "x", models: ["/modelId"] })).toThrow();
		expect(() => parseLaunchInput({ role: "lead", task: "x", models: [123] })).toThrow();
	});

	it("rejects missing or empty sharedWith when workspace is shared-*", async () => {
		const parseLaunchInput = await loadParseLaunchInput();
		expect(() => parseLaunchInput({ role: "reviewer", task: "Review", workspace: "shared-one-writer" })).toThrow(/sharedWith/);
		expect(() => parseLaunchInput({ role: "reviewer", task: "Review", workspace: "shared-multi-writer" })).toThrow(/sharedWith/);
		expect(() => parseLaunchInput({ role: "reviewer", task: "Review", workspace: "shared-one-writer", sharedWith: "" })).toThrow(/sharedWith/);
	});
});

describe("start_team_lead unified launch on oversight_host", () => {
	async function openFakeHost(
		calls: GoalCall[],
		options: { modelCheck?: (fieldOrModel: string, maybeModel?: string) => Promise<string | null>; routeWrap?: (route: TeamLeadRoute) => TeamLeadRoute } = {},
	) {
		const startOversightHost = await loadStartOversightHost();
		const model = goalModel({ onGoal: () => calls });
		const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
		const { port } = fakeProcessPort(files, {});
		const fake = fakeRoute();
		const route = options.routeWrap ? options.routeWrap(fake.route) : fake.route;
		const notifications = await fakeNotifier(storeFile);
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: model.models,
			route,
			ports: port,
			notifier: notifications.notifier,
			now: () => NOW,
			...(options.modelCheck === undefined ? {} : { modelCheck: options.modelCheck }),
		} as OversightHostOptions & { modelCheck?: unknown });
		openHarnesses.push(host.harness);
		return { host, fake, notifications };
	}

	it("starts a team lead on models[0] and persists role, models, workspace, and access across reopen", { timeout: TIMEOUT }, async () => {
		const { host, fake } = await openFakeHost([
			{
				name: "start_team_lead",
				args: {
					role: "reviewer",
					task: "Review diff",
					models: ["provider/m1", "provider/m2"],
					workspace: "own",
					access: "read",
				},
			},
		]);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Review diff`, "g-unified-1");
		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_team_lead", 1);
		expect(result?.isError).toBe(false);
		expect(result?.text).toContain(`started: ${CHILD_ID}`);
		expect(fake.startOptions[0]?.model).toBe("provider/m1");

		const recordsBefore = storedTeamLeadRecords(storeFile);
		expect(recordsBefore[CHILD_ID]).toMatchObject({
			childId: CHILD_ID,
			task: "Review diff",
			role: "reviewer",
			models: ["provider/m1", "provider/m2"],
			workspace: "own",
			access: "read",
			model: "provider/m1",
		});

		await host.harness.close(context);
		openHarnesses.pop();

		const adopted: TeamLeadRecord[] = [];
		const startOversightHost = await loadStartOversightHost();
		const reopenedRoute = fakeRoute();
		reopenedRoute.route.adopt = async (record) => {
			adopted.push(record);
		};
		const reopened = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: goalModel({ onGoal: () => [] }).models,
			route: reopenedRoute.route,
			ports: fakeProcessPort({}, {}).port,
			notifier: (await fakeNotifier(storeFile)).notifier,
			now: () => NOW,
		});
		openHarnesses.push(reopened.harness);

		expect(adopted).toHaveLength(1);
		expect(adopted[0]).toMatchObject({
			childId: CHILD_ID,
			role: "reviewer",
			models: ["provider/m1", "provider/m2"],
			workspace: "own",
			access: "read",
			model: "provider/m1",
		});
		const recordsAfter = storedTeamLeadRecords(storeFile);
		expect(recordsAfter[CHILD_ID]).toMatchObject({
			role: "reviewer",
			models: ["provider/m1", "provider/m2"],
			workspace: "own",
			access: "read",
		});
	});

	it("starts legacy { task, name } cleanly and defaults workspace to own and access to read-write", { timeout: TIMEOUT }, async () => {
		const { host, fake } = await openFakeHost([{ name: "start_team_lead", args: { task: "Fix bug", name: "builder" } }]);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Fix bug`, "g-legacy-1");
		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_team_lead", 1);
		expect(result?.isError).toBe(false);
		expect(result?.text).toContain(`started: ${CHILD_ID}`);
		expect(result?.text).toContain("name: builder");
		expect(fake.started).toEqual(["Fix bug"]);

		const records = storedTeamLeadRecords(storeFile);
		expect(records[CHILD_ID]).toMatchObject({
			childId: CHILD_ID,
			task: "Fix bug",
			role: "builder",
			workspace: "own",
			access: "read-write",
		});
	});

	it("refuses unknown fields by name and starts zero team leads", { timeout: TIMEOUT }, async () => {
		const { host, fake } = await openFakeHost([{ name: "start_team_lead", args: { role: "lead", task: "Fix bug", fooBar: 1 } }]);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Fix bug`, "g-unknown-1");
		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_team_lead", 1);
		expect(result).toBeDefined();
		expect(result!.text).toContain("fooBar");
		// Valid unified field `role` must not be flagged as unknown/disallowed.
		expect(result!.text).not.toMatch(/role:\s*unknown field/i);
		expect(result!.isError || result!.text.includes("started: none")).toBe(true);
		expect(fake.started).toEqual([]);
		expect((host as { teamLeads(): unknown[] }).teamLeads()).toEqual([]);
	});

	it("refuses an unlisted/uncheckable model in models with its cause and starts zero team leads when modelCheck is configured", { timeout: TIMEOUT }, async () => {
		const checked: string[] = [];
		const { host, fake } = await openFakeHost(
			[{ name: "start_team_lead", args: { role: "reviewer", task: "Review diff", models: ["provider/m1", "provider/unlisted"] } }],
			{
				modelCheck: async (fieldOrModel, maybeModel) => {
					const model = maybeModel ?? fieldOrModel;
					checked.push(model);
					return model === "provider/m1" ? null : `No model list holds ${model}, so nothing started`;
				},
			},
		);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Review diff`, "g-bad-model-1");
		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_team_lead", 1);
		expect(checked).toContain("provider/unlisted");
		expect(result?.isError).toBe(false);
		expect(result?.text).toContain("started: none");
		expect(result?.text).toContain("No model list holds provider/unlisted");
		expect(fake.started).toEqual([]);
		expect((host as { teamLeads(): unknown[] }).teamLeads()).toEqual([]);
	});

	it("prefers per-lead models fallbacks ahead of global Settings team_lead_fallbacks in S1 provider_recovery", { timeout: TIMEOUT }, async () => {
		const PROV_A = "provA/m1";
		const PROV_B = "provB/m2";
		const PROV_C = "provC/m3";
		const PROV_DEFAULT = "provC/default";
		await writeFile(
			configFile,
			`version: 1\nmodels:\n  team_lead: ${PROV_DEFAULT}\n  team_lead_fallbacks:\n    - ${PROV_C}\n`,
		);

		const entries: object[] = [{ type: "session", version: 3, id: "lead-session", cwd: "/work/app" }];
		const line = (value: unknown) => `${JSON.stringify(value)}\n`;
		const ran = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" });
		const text = () => entries.map(line).join("");
		const ports: ProcessPort = {
			async run(argv) {
				if (argv.some((arg) => arg.includes("session") || arg.includes("team-lead-"))) return ran(text());
				if (!argv.includes("read")) return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
				return ran(
					JSON.stringify({
						session_id: "lead-session",
						leaf_id: piSession.newestLeafId(text()),
						brief: "none",
						status: "open",
						needs_human: false,
						priority: "P2",
						steps: [],
						abstain: null,
					}),
				);
			},
		};
		const listed = [PROV_A, PROV_B, PROV_C, PROV_DEFAULT];
		const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
			run: async (argv) => {
				if (argv.some((arg) => arg.includes("lead-session") || arg.includes("team-lead-"))) return ran(text());
				if (argv.includes("--list-models")) return ran(modelTable(listed));
				return undefined;
			},
		});
		const route = (await loadCreateRpcTeamLeadRoute())({ machine, sessionDir: "/tmp/priority-dev-launch-recovery" } as never) as TeamLeadRoute;

		const timers: { ms: number; run: () => unknown }[] = [];
		const model = goalModel({
			onGoal: () => [{ name: "start_team_lead", args: { role: "builder", task: "Build feature", models: [PROV_A, PROV_B] } }],
		});
		const startOversightHost = await loadStartOversightHost();
		const host = await startOversightHost({
			storeFile,
			configFile,
			model: SCRIPTED_MODEL,
			models: model.models,
			route,
			ports,
			notifier: (await fakeNotifier(storeFile)).notifier,
			now: () => NOW,
			recoveryTimer: (run, ms) => {
				const timer = { ms, run };
				timers.push(timer);
				return () => void (timers.includes(timer) && timers.splice(timers.indexOf(timer), 1));
			},
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Build feature`, "g-recovery-1");
		const [startResult] = await waitForToolResults(host.harness, host.orchestratorId, "start_team_lead", 1);
		expect(startResult?.isError).toBe(false);
		expect(startResult?.text).not.toContain("started: none");
		expect(opened.calls).toHaveLength(1);

		const modelNow = () => {
			const { argv } = opened.calls.at(-1)!.options;
			return `${argv[argv.indexOf("--provider") + 1]}/${argv[argv.indexOf("--model") + 1]}`;
		};
		expect(modelNow()).toBe(PROV_A);

		const failAndWaitSwitch = async () => {
			const process = opened.calls.at(-1)!.process;
			process.emitStdout(line({ type: "agent_start" }));
			entries.push({
				type: "message",
				id: `m${entries.length}`,
				timestamp: new Date().toISOString(),
				message: { role: "assistant", content: [], stopReason: "error", errorMessage: "402 Insufficient credits" },
			});
			process.emitStdout(line({ type: "agent_settled" }));
			await waitUntil(() => timers.length, (count) => count === 1, 5_000);
			const before = opened.calls.reduce((sum, call) => sum + call.process.written.length, 0);
			const done = timers.shift()!.run();
			await waitUntil(() => opened.calls.reduce((sum, call) => sum + call.process.written.length, 0), (count) => count > before, 2_000).catch(() => {});
			opened.calls.at(-1)!.process.emitStdout(line({ type: "response", command: "prompt", success: true, data: { disposition: "started" } }));
			await done;
		};

		// First failure on provA/m1 must fall back to per-lead provB/m2 BEFORE Settings provC/m3.
		await failAndWaitSwitch();
		expect(modelNow()).toBe(PROV_B);

		// Second failure on provB/m2 then falls back to Settings team_lead_fallbacks provC/m3.
		await failAndWaitSwitch();
		expect(modelNow()).toBe(PROV_C);
	});
});
