// Each call that the host refuses with no error counts for the refused call guard: a call that starts, sends, or answers nothing.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type LoopHost, type LoopOptions, openLoopHost } from "../test_support/orchestrator_loop_scene.ts";
import { toolResultTexts } from "../test_support/oversight_modules.ts";
import { type Call, times } from "../test_support/repeating_call_model.ts";
import { CHILD_ID, CONTINUE_TEXT } from "../test_support/steer_gate_modules.ts";

const steer: Call = { name: "steer_team_lead", args: { childId: CHILD_ID, text: CONTINUE_TEXT, followsD1: true } };

let dir: string;
let scene: LoopHost;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "refused-results-"));
});

afterEach(async () => {
	await scene.close();
	await rm(dir, { recursive: true, force: true });
});

const open = async (options: LoopOptions = {}) => (scene = await openLoopHost(join(dir, "store.sqlite"), options));

/** A host with one team lead whose first stop the orchestrator has handled. */
async function openWithStoppedLead(options: LoopOptions = {}) {
	await open(options);
	await scene.host.startTeamLead("Fix the reader");
	await scene.fake.stop("m4");
	await scene.settled();
}

/** The requests that one input makes when the model calls `call` 12 times, and the results of its calls. */
async function loopOf(call: Call) {
	const before = scene.model.state.requests;
	scene.model.play(times(12, call));
	await scene.submit("go");
	const requests = (await scene.settled(before)) - before;
	return { requests, results: await toolResultTexts(scene.host.harness, scene.host.orchestratorId) };
}

describe("5 identical calls that start, send, or answer nothing end the run", () => {
	it.each<[string, Call, string]>([
		["inspect_workspace of an unknown team lead", { name: "inspect_workspace", args: { childId: "nobody", question: "what?" } }, "unknown team lead nobody"],
		["start_team_lead with a bad name", { name: "start_team_lead", args: { task: "do", name: "bad/name" } }, "started: none"],
		["start_team_lead with a secret that the engineer did not give", { name: "start_team_lead", args: { task: "Fix the reader with secret:GH_TOKEN" } }, "secret:GH_TOKEN"],
		["start_team_lead with a repo that the engineer did not give", { name: "start_team_lead", args: { task: "Fix the build in repo:acme/app" } }, "repo:acme/app"],
	])("%s", async (_what, call, answer) => {
		await open();
		const { requests, results } = await loopOf(call);
		expect(results[0]).toContain(answer);
		expect(requests).toBe(5);
	});

	it("a steer that was already sent, after the one call that sends it", async () => {
		await openWithStoppedLead();
		const { requests, results } = await loopOf(steer);
		expect(results[0]).toContain("outcome: sent");
		expect(results[1]).toContain("outcome: duplicate");
		expect(scene.fake.steered).toHaveLength(1);
		expect(requests).toBe(6);
	});

	it("a steer that is stale: the gate decided on an older reading", async () => {
		await openWithStoppedLead({ gate: () => ({ verdict: "ALLOW", ruleId: "test-allow", actionHash: "action-1", readingHash: "reading-older" }) });
		const { requests, results } = await loopOf(steer);
		expect(results[0]).toContain("outcome: stale");
		expect(scene.fake.steered).toEqual([]);
		expect(requests).toBe(5);
	});

	it("restart_team_lead of a team lead that already runs", async () => {
		await open();
		await scene.host.startTeamLead("Fix the reader");
		scene.fake.route.running = () => true;
		const { requests, results } = await loopOf({ name: "restart_team_lead", args: { childId: CHILD_ID } });
		expect(results[0]).toContain("already runs");
		expect(requests).toBe(5);
	});
});
