// A turn of a team lead, or of a sub agent of it, ends after 5 identical refused tool calls in a row.
import { afterEach, describe, expect, it, vi } from "vitest";
import { type LeadLoop, openLeadLoop } from "../../test_support/lead_loop_scene.ts";
import { type Call, times } from "../../test_support/repeating_call_model.ts";
import { type LeadFolder, writtenLeadFolder } from "../../test_support/team_lead_extension_scene.ts";

const probe: Call = { name: "probe", args: { a: "x", b: "y" } };
const echo: Call = { name: "echo", args: { a: "x" } };

let folder: LeadFolder;
let lead: LeadLoop;

async function open(mode: "rpc" | "print" = "rpc") {
	folder = await writtenLeadFolder("You are a team lead.");
	lead = await openLeadLoop(folder.agentDir, mode);
	return lead;
}

afterEach(async () => {
	await lead.close();
	await folder.remove();
	vi.unstubAllEnvs();
});

/** The requests that one prompt with these calls makes. */
async function requestsOf(calls: Call[], mode: "rpc" | "print" = "rpc"): Promise<number> {
	await open(mode);
	await lead.prompt("Fix the reader", calls);
	expect(lead.errors).toEqual([]);
	return lead.requests();
}

describe.each(["rpc", "print"] as const)("the extension in %s mode", (mode) => {
	it("ends the turn at the 5th identical call that fails", async () => {
		expect(await requestsOf(times(12, probe), mode)).toBe(5);
		expect(lead.results()).toEqual(times(5, probe).map(() => ({ tool: "probe", isError: true })));
	});
});

describe("what ends the turn of a lead", () => {
	it.each<[string, Call]>([
		["a tool that does not exist", { name: "missing_tool", args: {} }],
		["arguments that the tool does not take", { name: "strict", args: {} }],
		["a call that the extension blocks", { name: "Agent", args: { inherit_context: true } }],
		["a board call that the host refuses", { name: "board", args: { action: "read_thread", thread_id: "t1" } }],
	])("5 identical calls of %s", async (_what, call) => {
		expect(await requestsOf(times(12, call))).toBe(5);
		expect(lead.results().every((result) => result.isError)).toBe(true);
	});

	it("5 calls with the same arguments in another key order", async () => {
		const swapped: Call = { name: "probe", args: { b: "y", a: "x" } };
		expect(await requestsOf([probe, swapped, probe, swapped, probe, ...times(7, probe)])).toBe(5);
	});

	// The tool works, so only the cut-off answer refuses these calls.
	it("5 identical calls of answers that were cut off, and not before the 5th", async () => {
		expect(await requestsOf(times(12, { ...echo, cutOff: true }))).toBe(5);
		expect(lead.results().every((result) => result.isError)).toBe(true);
	});

	it("5 identical refused calls that follow other calls", async () => {
		expect(await requestsOf([echo, ...times(12, probe)])).toBe(6);
	});
});

describe("what lets the turn of a lead go on", () => {
	it.each<[string, Call[]]>([
		["4 refused calls, a successful other call, and 4 more", [...times(4, probe), echo, ...times(4, probe)]],
		["4 refused calls, a different refused call, and 4 more", [...times(4, probe), { name: "probe", args: { a: "z" } }, ...times(4, probe)]],
		["the same arguments to two tools in turn", times(4, probe).flatMap((call) => [call, { name: "other_probe", args: call.args }])],
		["refused calls with other arguments each time", Array.from({ length: 8 }, (_, at) => ({ name: "probe", args: { a: String(at) } }))],
		["identical successful calls", times(8, echo)],
		["4 refused calls, the same call that works once, and 4 more", times(9, { name: "flaky", args: {} })],
	])("%s", async (_what, calls) => {
		expect(await requestsOf(calls)).toBe(calls.length + 1);
	});

	it("the next prompt, which counts its refused calls from zero", async () => {
		await requestsOf(times(12, probe));
		await lead.prompt("Try another way", [probe, echo]);
		expect(lead.requests()).toBe(5 + 3);
	});
});
