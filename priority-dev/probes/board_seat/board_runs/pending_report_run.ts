// Kill a board host at each point of the restart report, restart it, and print what the orchestrator and the lead get.
// Run with: node board_runs/pending_report_run.ts [dir]
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BoardFamilyHost, BridgeResult, KillHook } from "../board_family_contract.ts";
import { openBoardFamilyHost } from "../board_family_host.ts";
import { answerBoardDialog } from "../pi_dialog_answer.ts";

const LEADS = ["alpha", "beta"];
const SCENARIOS = ["restart-only", "after-restart-write", "after-orchestrator-send", "before-response", "after-response"] as const;
const die = () => void process.kill(process.pid, "SIGKILL");
const open = (storeFile: string, at?: KillHook) => openBoardFamilyHost({ storeFile, leadIds: LEADS, at });

/** One `list_threads` call of alpha on the seeded channel, through the dialog. */
async function dialogCall(host: BoardFamilyHost, id: string, write: (line: string) => void | Promise<void> = () => {}) {
	const prefill = JSON.stringify({ v: 1, args: { action: "list_threads", channel_name: "blockers" } });
	const event = { type: "extension_ui_request", id, method: "editor", title: "priority-board", prefill };
	const line = await answerBoardDialog(event, host, "alpha", write);
	return JSON.parse((JSON.parse(line!) as { value: string }).value) as BridgeResult;
}

/** Die with `first` (alpha) and `third` (beta) in-flight and `second` (alpha) queued. */
async function interrupt(storeFile: string): Promise<void> {
	const reached: Record<string, PromiseWithResolvers<void>> = { first: Promise.withResolvers(), third: Promise.withResolvers() };
	const host = await open(storeFile, (point, requestId) => {
		if (point === "queued" && requestId === "second") die();
		if (point === "before-commit" && requestId in reached) {
			reached[requestId]!.resolve();
			return new Promise<void>(() => {});
		}
	});
	await host.callBoard("alpha", "seed", { action: "post", new_channel_name: "blockers", text: "seed" });
	const thread_id = (await host.boardPosts())[0]!.threadId;
	void host.callBoard("alpha", "first", { action: "reply", thread_id, text: "first" });
	await reached.first!.promise;
	void host.callBoard("beta", "third", { action: "reply", thread_id, text: "third" });
	await reached.third!.promise;
	await host.callBoard("alpha", "second", { action: "reply", thread_id: "x</board-pending>", text: "second" });
}

/** Die with `first` (alpha) committed to the board and not yet `done`. */
async function interruptAfterCommit(storeFile: string): Promise<void> {
	const host = await open(storeFile, (point, requestId) => {
		if (point === "after-commit" && requestId === "first") die();
	});
	await host.callBoard("alpha", "seed", { action: "post", new_channel_name: "blockers", text: "seed" });
	const thread_id = (await host.boardPosts())[0]!.threadId;
	await host.callBoard("alpha", "first", { action: "reply", thread_id, text: "first" });
}

async function runChild(storeFile: string, scenario: string): Promise<void> {
	setTimeout(() => process.exit(3), 20_000);
	if (scenario === "interrupt") await interrupt(storeFile);
	if (scenario === "interrupt-after-commit") await interruptAfterCommit(storeFile);
	const response = scenario === "before-response" || scenario === "after-response";
	const host = await open(storeFile, (point) => (point === scenario ? die() : undefined));
	if (response) {
		await dialogCall(host, "killed", (line) => {
			if (scenario === "after-response") appendFileSync(`${storeFile}.stdin`, line);
			die();
			return new Promise<void>(() => {});
		});
	}
	process.exit(3);
}

async function killAt(storeFile: string, scenario: string): Promise<void> {
	const child = spawn(process.execPath, [import.meta.filename, "--child", storeFile, scenario], { stdio: ["ignore", "inherit", "inherit"], timeout: 30_000 });
	const [code, signal] = await new Promise<[number | null, string | null]>((resolve) => child.once("close", (...end) => resolve(end)));
	if (signal !== "SIGKILL") throw new Error(`the host did not reach "${scenario}" (exit ${code}, signal ${signal})`);
}

/** The request ids in the notices of the line that the killed host wrote to stdin. */
async function writtenByKilledHost(storeFile: string): Promise<string[]> {
	const line = JSON.parse(await readFile(`${storeFile}.stdin`, "utf8")) as { value: string };
	return (JSON.parse(line.value) as BridgeResult).pending_outcomes!.map((notice) => notice.request_id);
}

/** Restart after the kill, make two calls, restart again, and read what each side got. */
async function report(storeFile: string) {
	const host = await open(storeFile);
	const next = await dialogCall(host, "next");
	const later = await dialogCall(host, "later");
	await host.close();
	const again = await open(storeFile);
	const inputs = await again.orchestratorInputs();
	const firstPosts = (await again.boardPosts()).filter((post) => post.text === "first").length;
	const marks = (await Promise.all(LEADS.map((lead) => again.pendingOutcomes(lead)))).flat();
	await again.close();
	return {
		orchestratorInputs: inputs,
		firstPosts,
		nextCall: { ok: next.ok, text: next.ok ? next.text : next.reason, pending_outcomes: next.pending_outcomes },
		laterCall: { ok: later.ok, pending_outcomes: later.pending_outcomes },
		storedOutcomes: marks.map(({ request_id, lead_reported, orchestrator_notified }) => ({ request_id, lead_reported, orchestrator_notified })),
	};
}

export async function runPendingReport({ dir }: { dir: string }) {
	const base = join(dir, "interrupted");
	await mkdir(base, { recursive: true });
	await killAt(join(base, "store.sqlite"), "interrupt");
	const runs = [];
	for (const scenario of SCENARIOS) {
		// Each scenario starts from a copy of the same interrupted store.
		await cp(base, join(dir, scenario), { recursive: true });
		const storeFile = join(dir, scenario, "store.sqlite");
		if (scenario !== "restart-only") await killAt(storeFile, scenario);
		const written = scenario === "after-response" ? await writtenByKilledHost(storeFile) : undefined;
		runs.push({ scenario, ...(written && { writtenByKilledHost: written }), ...(await report(storeFile)) });
	}
	// The kill between the Durable commit and the `done` write has its own store.
	const afterCommit = join(dir, "after-commit");
	await mkdir(afterCommit, { recursive: true });
	await killAt(join(afterCommit, "store.sqlite"), "interrupt-after-commit");
	runs.push({ scenario: "after-commit", ...(await report(join(afterCommit, "store.sqlite"))) });
	return runs;
}

if (import.meta.main) {
	const [first, storeFile, scenario] = process.argv.slice(2);
	if (first === "--child") await runChild(storeFile!, scenario!);
	else console.log(JSON.stringify(await runPendingReport({ dir: first ?? (await mkdtemp(join(tmpdir(), "board-report-run-"))) }), null, 2));
}
