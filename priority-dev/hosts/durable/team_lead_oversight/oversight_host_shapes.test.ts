import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message } from "@earendil-works/pi-ai";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, type Harness, UsageDoc } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { setCostTarget } from "../cost_target/goal_spend.ts";
import type { TeamLeadRecord } from "../stop_delivery/team_lead_route.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { GOAL_INTRO, type GoalCall, goalModel } from "../test_support/goal_model.ts";
import { fakeRoute, loadStartOversightHost, type OversightHostOptions } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { context, isIdle, waitUntil } from "../test_support/transcript_reader.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";

// Slice 9, "A YAML file describes a shape" (epic ensemble-shapes/S3).
// Tests list_shapes and start_shape orchestrator tools on oversight_host with shapesDir:
// listing valid shapes, starting roles via unified launch path with overrides,
// refusing bad shape files (secrets/repo/steps) with field name and line number,
// validating models with modelCheck, and enforcing the Slice 6 spendAllowed budget guard.

const NOW = 1_700_000_000_000;
const TIMEOUT = 30_000;

const BUILDER_REVIEWER_YAML = [
	"shape: builder-reviewer",
	"use_when: Code changes that need a second opinion",
	"roles:",
	"  builder:  { count: 1, models: [prov/builder-a, prov/builder-b], workspace: own }",
	"  reviewer: { count: 1, models: [prov/reviewer-c], workspace: own, access: read }",
	"combine: builder",
	"limits: { review_rounds: 2 }",
	"",
].join("\n");

const BAD_SECRET_YAML = [
	"shape: bad-secret",
	"use_when: Contains forbidden secrets field",
	"roles:",
	"  builder: { count: 1, models: [prov/builder-a], workspace: own }",
	"secrets: [SHAPE_SECRET_GUARD]",
	"",
].join("\n");

const BAD_REPO_YAML = [
	"shape: bad-repo",
	"use_when: Contains forbidden repo field",
	"repo: acme/forbidden",
	"roles:",
	"  builder: { count: 1, models: [prov/builder-a], workspace: own }",
	"",
].join("\n");

const BAD_STEPS_YAML = [
	"shape: bad-steps",
	"use_when: Contains forbidden steps field",
	"roles:",
	"  builder: { count: 1, models: [prov/builder-a], workspace: own }",
	"steps: [step-one, step-two]",
	"",
].join("\n");

let dir: string;
let shapesDir: string;
let storeFile: string;
const openHarnesses: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "oversight-shapes-"));
	shapesDir = join(dir, "shapes");
	storeFile = join(dir, "store.sqlite");
	const { mkdir } = await import("node:fs/promises");
	await mkdir(shapesDir, { recursive: true });
	await writeFile(join(shapesDir, "builder-reviewer.yaml"), BUILDER_REVIEWER_YAML);
	await writeFile(join(shapesDir, "bad-secret.yaml"), BAD_SECRET_YAML);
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

function multiLeadFakeRoute() {
	const fake = fakeRoute();
	let seq = 0;
	const origStart = fake.route.start;
	fake.route.start = async (task, options) => {
		const started = await origStart(task, options);
		seq += 1;
		return { ...started, childId: `team-lead-${seq}` };
	};
	return fake;
}

async function openShapesHost(
	calls: GoalCall[],
	options: {
		models?: OversightHostOptions["models"];
		modelCheck?: (fieldOrModel: string, maybeModel?: string) => Promise<string | null>;
	} = {},
) {
	const startOversightHost = await loadStartOversightHost();
	const model = goalModel({ onGoal: () => calls });
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: JSON.stringify({ type: "session", version: 3, id: "s1", cwd: "/work" }) };
	const { port } = fakeProcessPort(files, {});
	const fake = multiLeadFakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: options.models ?? model.models,
		route: fake.route,
		ports: port,
		notifier: notifications.notifier,
		now: () => NOW,
		shapesDir,
		...(options.modelCheck === undefined ? {} : { modelCheck: options.modelCheck }),
	} as OversightHostOptions & { shapesDir?: string; modelCheck?: unknown });
	openHarnesses.push(host.harness);
	return { host, fake, model, notifications };
}

describe("list_shapes and start_shape on oversight_host", () => {
	it("offers list_shapes and start_shape and lists valid shapes from shapesDir without leaking invalid files' secrets", { timeout: TIMEOUT }, async () => {
		const { host, model } = await openShapesHost([{ name: "list_shapes", args: {} }]);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Inspect shapes`, "g-list-shapes-1");
		const calls = await waitUntil(
			async () => model.calls,
			(seen) => seen.length >= 1,
			5_000,
		);
		expect(calls[0]?.toolNames).toEqual(expect.arrayContaining(["list_shapes", "start_shape"]));

		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "list_shapes", 1);
		expect(result?.isError).toBe(false);
		expect(result?.text).toContain("builder-reviewer");
		expect(result?.text).toContain("Code changes that need a second opinion");
		expect(result?.text).not.toContain("SHAPE_SECRET_GUARD");
	});

	it("starts all roles of a shape via the unified launch path with per-role model overrides applied", { timeout: TIMEOUT }, async () => {
		const { host, fake } = await openShapesHost([
			{
				name: "start_shape",
				args: {
					shape: "builder-reviewer",
					task: "Build auth",
					overrides: { roles: { reviewer: { models: ["prov/custom"] } } },
				},
			},
		]);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Build auth`, "g-start-shape-1");
		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_shape", 1);
		expect(result?.isError).toBe(false);
		expect(result?.text).toContain("team-lead-1");
		expect(result?.text).toContain("team-lead-2");

		expect(fake.started).toHaveLength(2);
		expect(fake.startOptions.map((opt) => opt.model)).toEqual(["prov/builder-a", "prov/custom"]);

		const records = storedTeamLeadRecords(storeFile);
		expect(records["team-lead-1"]).toMatchObject({
			childId: "team-lead-1",
			role: "builder",
			models: ["prov/builder-a", "prov/builder-b"],
			workspace: "own",
			access: "read-write",
			model: "prov/builder-a",
		});
		expect(records["team-lead-2"]).toMatchObject({
			childId: "team-lead-2",
			role: "reviewer",
			models: ["prov/custom"],
			workspace: "own",
			access: "read",
			model: "prov/custom",
		});
		expect((host as { teamLeads(): unknown[] }).teamLeads()).toHaveLength(2);
	});

	it("applies role count and task overrides when starting a shape", { timeout: TIMEOUT }, async () => {
		const { host, fake } = await openShapesHost([
			{
				name: "start_shape",
				args: {
					shape: "builder-reviewer",
					task: "Build auth",
					overrides: {
						roles: {
							builder: { count: 2, task: "Implement OAuth endpoints" },
						},
					},
				},
			},
		]);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Build auth`, "g-start-shape-count-1");
		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_shape", 1);
		expect(result?.isError).toBe(false);
		expect(fake.started).toHaveLength(3);
		expect(fake.started.filter((task) => task.includes("Implement OAuth endpoints"))).toHaveLength(2);
		expect((host as { teamLeads(): unknown[] }).teamLeads()).toHaveLength(3);
	});

	it.each([
		["bad-secret", "secrets", 5, "SHAPE_SECRET_GUARD", BAD_SECRET_YAML],
		["bad-repo", "repo", 3, "acme/forbidden", BAD_REPO_YAML],
		["bad-steps", "steps", 5, "step-one", BAD_STEPS_YAML],
	] as const)(
		"refuses start_shape on %s naming %s at line %d, starting zero team leads",
		{ timeout: TIMEOUT },
		async (shapeName, field, line, hiddenValue, yaml) => {
			await writeFile(join(shapesDir, `${shapeName}.yaml`), yaml);
			const { host, fake } = await openShapesHost([
				{ name: "start_shape", args: { shape: shapeName, task: "Do work" } },
			]);

			await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Do work`, `g-bad-${shapeName}`);
			const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_shape", 1);
			expect(result).toBeDefined();
			expect(result!.text).not.toContain("Tool start_shape is not available");
			expect(result!.isError || result!.text.includes("started: none") || result!.text.toLowerCase().includes("refused") || result!.text.toLowerCase().includes("failure")).toBe(true);
			expect(result!.text).toContain(field);
			expect(result!.text).toMatch(new RegExp(`\\bline ${line}\\b`, "i"));
			expect(result!.text).not.toContain(hiddenValue);
			expect(fake.started).toEqual([]);
			expect((host as { teamLeads(): unknown[] }).teamLeads()).toEqual([]);
		},
	);

	it("refuses start_shape on an unknown shape name and starts zero team leads", { timeout: TIMEOUT }, async () => {
		const { host, fake } = await openShapesHost([
			{ name: "start_shape", args: { shape: "does-not-exist", task: "Do work" } },
		]);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Do work`, "g-missing-shape");
		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_shape", 1);
		expect(result).toBeDefined();
		expect(result!.text).not.toContain("Tool start_shape is not available");
		expect(result!.text).toContain("does-not-exist");
		expect(result!.isError || result!.text.includes("started: none") || result!.text.toLowerCase().includes("unknown") || result!.text.toLowerCase().includes("not found")).toBe(true);
		expect(fake.started).toEqual([]);
		expect((host as { teamLeads(): unknown[] }).teamLeads()).toEqual([]);
	});

	it("validates shape role models via modelCheck before starting any team lead", { timeout: TIMEOUT }, async () => {
		const checked: string[] = [];
		const { host, fake } = await openShapesHost(
			[
				{
					name: "start_shape",
					args: {
						shape: "builder-reviewer",
						task: "Build auth",
						overrides: { roles: { reviewer: { models: ["prov/unlisted"] } } },
					},
				},
			],
			{
				modelCheck: async (fieldOrModel, maybeModel) => {
					const candidate = maybeModel ?? fieldOrModel;
					checked.push(candidate);
					return candidate === "prov/unlisted" ? `No model list holds ${candidate}, so nothing started` : null;
				},
			},
		);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Build auth`, "g-model-check-shape");
		const [result] = await waitForToolResults(host.harness, host.orchestratorId, "start_shape", 1);
		expect(checked).toContain("prov/unlisted");
		expect(result).toBeDefined();
		expect(result!.text).toContain("No model list holds prov/unlisted");
		expect(fake.started).toEqual([]);
		expect((host as { teamLeads(): unknown[] }).teamLeads()).toEqual([]);
	});

	it("enforces spendAllowed budget guard on start_shape and starts zero team leads when over budget", { timeout: TIMEOUT }, async () => {
		const gated = gatedModel();
		const { host, fake } = await openShapesHost([], { models: gated.models });

		await host.harness.commit(async (tx) => {
			const usage = await tx.doc(UsageDoc, Number(host.orchestratorId) as ConversationId);
			usage.models["openrouter/anthropic/claude-sonnet"] = {
				input: 1000,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 1000,
				cost: { input: 2.0, output: 0, cacheRead: 0, cacheWrite: 0, total: 2.0 },
			};
		}, BACKGROUND_CONTEXT);

		await setCostTarget(host.harness, { orchestratorId: "root" }, null);
		gated.hold();
		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Build auth`, "g-budget-shape");
		await waitUntil(async () => gated.requests.length, (n) => n > 0, 5_000);

		await setCostTarget(host.harness, { orchestratorId: "root" }, 1.0);
		gated.callNext("start_shape", { shape: "builder-reviewer", task: "Build auth" });
		gated.release();
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), Boolean, 5_000);

		const [result] = await toolResultsOf(host.harness, host.orchestratorId, "start_shape");
		expect(result).toBeDefined();
		expect(result!.text).not.toContain("Tool start_shape is not available");
		expect(result!.text).toMatch(/cost target|budget/i);
		expect(fake.started).toEqual([]);
		expect((host as { teamLeads(): unknown[] }).teamLeads()).toEqual([]);
	});
});
