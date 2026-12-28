// The refused call guard of a team lead, and the inputs that arrive while its model repeats a call: none is lost, and each counts from zero.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type LeadLoop, openLeadLoop } from "../../test_support/lead_loop_scene.ts";
import { type Call, times } from "../../test_support/repeating_call_model.ts";
import { type LeadFolder, writtenLeadFolder } from "../../test_support/team_lead_extension_scene.ts";

const probe: Call = { name: "probe", args: { a: "x" } };
const echo: Call = { name: "echo", args: { a: "x" } };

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
