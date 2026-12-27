import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { BoardArgs, BridgeResult, PendingNotice } from "./board_family_contract.ts";
import { answerBoardDialog } from "./pi_dialog_answer.ts";
import { runToKill } from "./test_support/kill_board_host.ts";
import { exportOf } from "./test_support/board_seat_modules.ts";
import { closeHost, closeSeatHosts, NOT_RUN, type OpenSeatCallHost, type SeatCallHost, tempStore, UNKNOWN } from "./test_support/seat_call_modules.ts";

const SCRIPT = join(import.meta.dirname, "test_support", "killable_notice_process.ts");
const STORE_FLAGS = /lead_reported|orchestrator_notified/;
const ALPHA = [
	{ request_id: "first", action: "reply", outcome: UNKNOWN },
	{ request_id: "second", action: "reply", outcome: NOT_RUN },
];
const BETA = [{ request_id: "third", action: "reply", outcome: UNKNOWN }];

const hosts: SeatCallHost[] = [];

afterEach(async () => {
	for (const host of hosts.splice(0)) await closeHost(host);
	await closeSeatHosts();
});

async function openHost(storeFile: string): Promise<SeatCallHost> {
	const open = await exportOf<OpenSeatCallHost>("../board_family_host.ts", "openBoardFamilyHost");
	const host = await open({ storeFile, leadIds: ["alpha", "beta"] });
	hosts.push(host);
	return host;
}

async function shut(host: SeatCallHost): Promise<void> {
	hosts.splice(hosts.indexOf(host), 1);
	await host.close();
}

async function killAt(storeFile: string, scenario: string): Promise<void> {
	const child = spawn(process.execPath, [SCRIPT, storeFile, scenario], { stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 });
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	const [code, signal] = await new Promise<[number | null, string | null]>((resolve) => child.once("close", (c, s) => resolve([c, s])));
	expect(signal, `the host must reach the kill of "${scenario}" (exit ${code})\n${output}`).toBe("SIGKILL");
}

async function interruptedStore(): Promise<string> {
	const storeFile = await tempStore();
	await killAt(storeFile, "interrupt");
	return storeFile;
}

/** The `board-pending` inputs of the orchestrator conversation, over the whole life of the store. */
const pendingInputs = async (host: SeatCallHost) => (await host.orchestratorInputs()).filter((input) => input.startsWith("<board-pending"));

const byId = (notices: PendingNotice[]) => [...notices].sort((a, b) => a.request_id.localeCompare(b.request_id));

/** One block: its lead label, its notices, and proof that the body is quoted data. */
function parseBlock(input: string): { lead: string; notices: PendingNotice[] } {
	const match = input.match(/^<board-pending lead="([^"]+)">\n([^<>]*)\n<\/board-pending>$/);
	expect(match, `not one quoted board-pending block: ${input}`).not.toBeNull();
	return { lead: match![1]!, notices: byId(JSON.parse(match![2]!) as PendingNotice[]) };
}

/** One board call through the dialog, as the host answers a live Pi process. */
async function dialogCall(host: SeatCallHost, id: string, args: BoardArgs): Promise<BridgeResult> {
	const event = { type: "extension_ui_request", id, method: "editor", title: "priority-board", prefill: JSON.stringify({ v: 1, args }) };
	const line = await answerBoardDialog(event, host, "alpha", () => {});
	expect(line).not.toMatch(STORE_FLAGS);
	return JSON.parse((JSON.parse(line!) as { value: string }).value) as BridgeResult;
}

const noticesOf = (result: BridgeResult) => byId(result.pending_outcomes ?? []).map(({ request_id, action, outcome }) => ({ request_id, action, outcome }));

describe("each interrupted call is reported", () => {
	it("sends the orchestrator one quoted board-pending input per lead, with no post, and no copy later", async () => {
		const storeFile = await interruptedStore();
		const restarted = await openHost(storeFile);
		const inputs = await pendingInputs(restarted);
		expect(inputs).toHaveLength(2);
		for (const input of inputs) expect(input).not.toMatch(STORE_FLAGS);
		const blocks = inputs.map(parseBlock).sort((a, b) => a.lead.localeCompare(b.lead));
		expect(blocks.map((block) => block.lead)).toEqual(["team-lead-alpha", "team-lead-beta"]);
		expect(blocks[0]!.notices).toEqual([
			{ ...ALPHA[0], thread_id: expect.any(String) },
			{ ...ALPHA[1], thread_id: "x</board-pending>" },
		]);
		expect(blocks[1]!.notices).toEqual([{ ...BETA[0], thread_id: expect.any(String) }]);
		expect((await restarted.boardPosts()).map((post) => post.text)).toEqual(["seed"]);
		await shut(restarted);

		expect(await pendingInputs(await openHost(storeFile))).toEqual(inputs);
	}, 60_000);

	it("sends the input at the next start after a kill between the restart write and the send", async () => {
		const storeFile = await interruptedStore();
		await killAt(storeFile, "after-restart-write");
		const restarted = await openHost(storeFile);
		const inputs = await pendingInputs(restarted);
		expect(inputs.map((input) => parseBlock(input).lead).sort()).toEqual(["team-lead-alpha", "team-lead-beta"]);
		await shut(restarted);
		expect(await pendingInputs(await openHost(storeFile))).toEqual(inputs);
	}, 60_000);

	it("gives at most one more input after a kill between the orchestrator send and its mark", async () => {
		const storeFile = await interruptedStore();
		await killAt(storeFile, "after-orchestrator-send");
		const restarted = await openHost(storeFile);
		const inputs = await pendingInputs(restarted);
		const leads = inputs.map((input) => parseBlock(input).lead);
		for (const lead of ["team-lead-alpha", "team-lead-beta"]) {
			const count = leads.filter((found) => found === lead).length;
			expect(count, `inputs for ${lead}`).toBeGreaterThanOrEqual(1);
			expect(count, `inputs for ${lead}`).toBeLessThanOrEqual(2);
		}
		await shut(restarted);
		expect(await pendingInputs(await openHost(storeFile))).toEqual(inputs);
	}, 60_000);

	it("gives the lead's next call its own result and the outcomes, and the call after it none", async () => {
		const storeFile = await interruptedStore();
		await shut(await openHost(storeFile));
		const host = await openHost(storeFile);
		expect((await host.pendingOutcomes("alpha")).map((outcome) => outcome.request_id).sort()).toEqual(["first", "second"]);

		const threadId = (await host.boardPosts())[0]!.threadId;
		const next = await dialogCall(host, "next", { action: "read_thread", thread_id: threadId });
		expect(next.ok, "the call still runs").toBe(true);
		expect(next.ok ? next.text : "").toContain("seed");
		expect(noticesOf(next)).toEqual(ALPHA);

		const later = await dialogCall(host, "later", { action: "get_channels" });
		expect(later.ok).toBe(true);
		expect(later.pending_outcomes).toBeUndefined();
	}, 60_000);

	it("reports a call killed after its commit, with its post on the board once", async () => {
		const storeFile = await tempStore();
		const end = await runToKill(storeFile, "after-commit");
		expect(end.signal, `the host must reach the kill point (exit ${end.code})\n${end.output}`).toBe("SIGKILL");

		const host = await openHost(storeFile);
		const inputs = await pendingInputs(host);
		expect(inputs).toHaveLength(1);
		const block = parseBlock(inputs[0]!);
		expect(block.lead).toBe("team-lead-alpha");
		const report = { request_id: "first", action: "reply", outcome: UNKNOWN };
		expect(block.notices).toEqual([{ ...report, thread_id: expect.any(String) }]);

		const threadId = (await host.boardPosts())[0]!.threadId;
		const next = await dialogCall(host, "next", { action: "read_thread", thread_id: threadId });
		expect(next.ok ? next.text : next, "the call keeps its own result").toContain("first");
		expect(noticesOf(next)).toEqual([report]);
		expect((await host.boardPosts()).filter((post) => post.text === "first")).toHaveLength(1);
	}, 60_000);

	it("still delivers the notice after a kill before the response", async () => {
		const storeFile = await interruptedStore();
		await killAt(storeFile, "before-response");
		const host = await openHost(storeFile);
		expect(noticesOf(await dialogCall(host, "next", { action: "get_channels" }))).toEqual(ALPHA);
		expect((await dialogCall(host, "later", { action: "get_channels" })).pending_outcomes).toBeUndefined();
	}, 60_000);

	it("shows the notice once more after a kill between the response and its mark, then not again", async () => {
		const storeFile = await interruptedStore();
		await killAt(storeFile, "after-response");
		const sent = JSON.parse((JSON.parse(await readFile(`${storeFile}.stdin`, "utf8")) as { value: string }).value) as BridgeResult;
		expect(noticesOf(sent), "the killed host had written the notice").toEqual(ALPHA);

		const host = await openHost(storeFile);
		expect(noticesOf(await dialogCall(host, "next", { action: "get_channels" }))).toEqual(ALPHA);
		expect((await dialogCall(host, "later", { action: "get_channels" })).pending_outcomes).toBeUndefined();
		await shut(host);
		const again = await openHost(storeFile);
		expect((await dialogCall(again, "last", { action: "get_channels" })).pending_outcomes).toBeUndefined();
	}, 60_000);
});
