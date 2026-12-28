// The refused call guard of a team lead, and the inputs that arrive while its model repeats a call: none is lost, and each counts from zero.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type LeadLoop, openLeadLoop } from "../../test_support/lead_loop_scene.ts";
import { type Call, times } from "../../test_support/repeating_call_model.ts";
import { type LeadFolder, writtenLeadFolder } from "../../test_support/team_lead_extension_scene.ts";

const probe: Call = { name: "probe", args: { a: "x" } };
const echo: Call = { name: "echo", args: { a: "x" } };
const unknown: Call = { name: "missing_tool", args: {} };
const LATER_INPUT = "later, also check the writer";
// A real wait: that no further request comes has no event to wait for.
const settle = () => new Promise((resolve) => setTimeout(resolve, 500));

let folder: LeadFolder;
let lead: LeadLoop;

beforeEach(async () => {
	folder = await writtenLeadFolder("You are a team lead.");
	lead = await openLeadLoop(folder.agentDir, "rpc");
});

afterEach(async () => {
	await lead.close();
	await folder.remove();
	vi.unstubAllEnvs();
});

/**
 * One prompt with `calls`, where `at` runs before the model answers the request of its number. Gives the newest message that each request
 * showed the model, after the lead has made `expected` requests and is idle, or after it gave up.
 */
async function run(calls: Call[], at: Record<number, () => unknown>, expected: number): Promise<string[]> {
	const seen: string[] = [];
	lead.onRequest(async (request, newest) => {
		seen.push(newest);
		await at[request]?.();
	});
	await lead.prompt("Fix the reader", calls);
	await vi.waitFor(() => expect(lead.idle() && lead.requests() >= expected).toBe(true), 3_000).catch(() => {});
	expect(lead.errors).toEqual([]);
	return seen;
}

describe("an input that arrives while the calls repeat", () => {
	it("a queued follow-up counts its refused calls from zero", async () => {
		await run(times(4, probe), { 2: () => lead.queue("Also check the writer", "followUp"), 6: () => lead.play([probe, echo]) }, 8);
		expect(lead.requests()).toBe(8);
	});

	it("a steer that arrives while the turn is being ended reaches the model, and its refused calls count from zero", async () => {
		const seen = await run(times(17, probe), { 5: () => lead.queue("Look in the other folder", "steer") }, 10);
		expect(seen[5]).toBe("Look in the other folder");
		expect(lead.requests()).toBe(10);
	});

	it("a follow-up that was queued during the loop runs after the turn ends", async () => {
		const seen = await run(times(12, probe), { 2: () => lead.queue("later, also check the writer", "followUp") }, 6);
		expect(seen[5]).toBe("later, also check the writer");
		expect(lead.requests()).toBe(6);
	});
});

describe("a waiting follow-up and the calls that Pi changes or that would succeed", () => {
	it("is answered when the tool takes a number and the model sends it as a string", async () => {
		const seen = await run(times(40, { name: "measure", args: { n: "1" } }), { 2: () => lead.queue(LATER_INPUT, "followUp") }, 6);
		expect(seen[5]).toBe(LATER_INPUT);
		expect(lead.requests()).toBe(6);
	});

	it("does not stop the 5th identical call from running when that call succeeds", async () => {
		const seen = await run([...times(5, { name: "flaky", args: {} }), echo], { 2: () => lead.queue(LATER_INPUT, "followUp") }, 8);
		expect(lead.results()).toEqual([
			...Array.from({ length: 4 }, () => ({ tool: "flaky", isError: true })),
			{ tool: "flaky", isError: false },
			{ tool: "echo", isError: false },
		]);
		expect(seen[7]).toBe(LATER_INPUT);
		expect(lead.requests()).toBe(8);
	});
});

describe("an input that waits when the guard ends the turn, for a tool that does not exist", () => {
	it("a steer reaches the model, whose refused calls then count from zero", async () => {
		await run(times(40, unknown), { 5: () => lead.queue("Look in the other folder", "steer") }, 10);
		await settle();
		expect(lead.userTexts()).toContain("Look in the other folder");
		expect(lead.requests()).toBe(10);
	});

	it("a follow-up that the model never stops to take is answered when the turn ends, and then the lead is idle", async () => {
		const seen = await run(times(40, unknown), { 2: () => lead.queue(LATER_INPUT, "followUp") }, 6);
		await settle();
		expect(seen[5]).toBe(LATER_INPUT);
		expect(lead.requests()).toBe(6);
		expect(lead.idle()).toBe(true);
	});
});
