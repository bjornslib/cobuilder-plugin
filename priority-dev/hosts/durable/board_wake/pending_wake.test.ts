import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { createRegistry, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { describe, expect, it } from "vitest";
import { seatCallStore } from "../team_lead_board/seat_calls/seat_call_store.ts";
import { textsOf } from "../test_support/transcript_reader.ts";
import { HOSTILE_THREAD } from "./killable_pending_host.ts";
import { START, testClock } from "./wake_host.ts";
import { blocks, type Host, LEAD_A, LEAD_B, openHost, post, storeFile } from "./wake_scene.ts";

// Slice 15 of priority-dev-board: a restart reports each interrupted call to the orchestrator.

const NOT_RUN = "not run: the host restarted";
const UNKNOWN = "outcome unknown: the host restarted during the call";
const TIMEOUT = 150_000;
const SCRIPT = join(import.meta.dirname, "killable_pending_host.ts");
// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

const ZETA = { request_id: "zeta", action: "reply", thread_id: "thread-z", outcome: UNKNOWN };
const ALPHA = { request_id: "alpha", action: "help", outcome: NOT_RUN };
const GAMMA = { request_id: "gamma", action: "read_thread", thread_id: HOSTILE_THREAD, outcome: UNKNOWN };
const DELTA = { request_id: "delta", action: "help", outcome: UNKNOWN };
const BOTH = [
	{ lead: LEAD_A, notices: [ALPHA, ZETA] },
	{ lead: LEAD_B, notices: [GAMMA] },
];

async function killed(store: string, scenario: "interrupt" | "again" | "before-send" | "after-send"): Promise<string> {
	const child = spawn(process.execPath, ["--import", RESOLVE_TS, SCRIPT, store, scenario], { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
	expect(signal, output).toBe("SIGKILL");
	return store;
}

/** The request ids of the `board-pending` inputs that the store holds. */
function sentIds(store: string): string[] {
	const db = new DatabaseSync(store, { readOnly: true });
	try {
		return (db.prepare("SELECT request_id FROM submissions WHERE request_id LIKE 'pending:%' ORDER BY id").all() as { request_id: string }[]).map((row) => row.request_id);
	} finally {
		db.close();
	}
}

/** The `board-pending` blocks of the orchestrator's transcript, one for each input, ordered by lead and then by request id. */
async function reports(h: Host) {
	const inputs = (await textsOf(h.harness, h.orchestratorId, "user")).filter((text) => text.includes("<board-pending"));
	return inputs
		.map((input) => {
			const block = /^<board-pending lead="([^"<>]*)">\n([^\n<>]*)\n<\/board-pending>$/.exec(input);
			expect(block, `one input is one quoted block: ${input}`).not.toBeNull();
			const notices = JSON.parse(block![2]!) as { request_id: string }[];
			return { lead: block![1]!, notices: notices.sort((a, b) => a.request_id.localeCompare(b.request_id)) };
		})
		.sort((a, b) => a.lead.localeCompare(b.lead) || a.notices[0]!.request_id.localeCompare(b.notices[0]!.request_id));
}

/** Wait for `count` reports, then give a late one, and the mark, the time to happen. */
async function expectReports(h: Host, count: number) {
	for (let i = 0; i < 150 && (await reports(h)).length < count; i++) {
		h.clock.advance(0);
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	for (let i = 0; i < 25; i++) {
		h.clock.advance(5000);
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	const found = await reports(h);
	expect(found.length, `board-pending inputs: ${JSON.stringify(found)}`).toBe(count);
	return found;
}

let day = 0;
/** A new host on the store, each one later than the one before. */
const restarted = (store: string, options: { dailyCap?: number } = {}) => openHost(store, testClock(START + ++day * 60_000), options);

/** Each request id names its lead and its request ids in sorted order. */
function expectIds(ids: string[]) {
	expect([...ids].sort()).toEqual([expect.stringMatching(new RegExp(`^pending:${LEAD_A}:.*alpha.*zeta`)), expect.stringMatching(new RegExp(`^pending:${LEAD_B}:.*gamma`))]);
}

describe("a restart with interrupted calls", () => {
	it("sends one quoted input for each lead with no post, marks them, and leaves the notices to the leads", { timeout: TIMEOUT }, async () => {
		const store = await killed(storeFile(), "interrupt");
		const h = await restarted(store);
		expect(await expectReports(h, 2)).toEqual(BOTH);
		expectIds(sentIds(store));
		// The report to the orchestrator is not the report to the lead.
		const notices = await seatCallStore(h.harness).pendingNotices(LEAD_A);
		expect(notices.map((notice) => notice.request_id).sort()).toEqual(["alpha", "zeta"]);
		await h.close();

		// A further restart sends none.
		const again = await restarted(store);
		await expectReports(again, 2);
		expectIds(sentIds(store));
		await again.close();

		// Only a mark keeps the old outcomes out of the list of a later interrupted call.
		await killed(store, "again");
		const third = await restarted(store);
		const found = await expectReports(third, 3);
		expect(found.filter((report) => report.lead === LEAD_A).map((report) => report.notices)).toEqual([[ALPHA, ZETA], [DELTA]]);
		expect(sentIds(store)).toHaveLength(3);
	});

	it("is not held back by the daily cap on wakes, and takes none of it", { timeout: TIMEOUT }, async () => {
		const store = await killed(storeFile(), "interrupt");
		const h = await restarted(store, { dailyCap: 1 });
		await expectReports(h, 2);
		await post(h, LEAD_A, "still wakes");
		for (let i = 0; i < 100 && (await h.inputs()).length < 1; i++) {
			h.clock.advance(5000);
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		expect((await h.inputs()).flatMap((input) => blocks(input).map((block) => block.text))).toEqual(["still wakes"]);
	});

	it("reports an outcome that the lead already got", { timeout: TIMEOUT }, async () => {
		const store = await killed(storeFile(), "interrupt");
		// The restart write, then the mark of the lead, with no host that could report.
		const storage = await openNodeSqliteStorage(store);
		const harness = await Harness.open(storage, { models: createModels(), registry: createRegistry() }, BACKGROUND_CONTEXT);
		await seatCallStore(harness).restartWrite();
		await seatCallStore(harness).markReported(LEAD_A, ["alpha", "zeta"]);
		await harness.close(BACKGROUND_CONTEXT);

		const h = await restarted(store);
		expect(await expectReports(h, 2)).toEqual(BOTH);
	});

	it.each(["before-send", "after-send"] as const)("%s kill: each lead is reported once, and a later list holds no old outcome", { timeout: TIMEOUT }, async (point) => {
		const store = await killed(await killed(storeFile(), "interrupt"), point);
		expect(sentIds(store), "what the dead host sent").toHaveLength(point === "before-send" ? 0 : 1);

		const h = await restarted(store);
		expect(await expectReports(h, 2)).toEqual(BOTH);
		expectIds(sentIds(store));
		await h.close();

		await killed(store, "again");
		const next = await restarted(store);
		const found = await expectReports(next, 3);
		expect(found.filter((report) => report.lead === LEAD_A).map((report) => report.notices)).toEqual([[ALPHA, ZETA], [DELTA]]);
	});
});

describe("the orchestrator's instructions", () => {
	it("orchestrator_judgement/goal_instructions.md names restart_team_lead", () => {
		expect(readFileSync(join(import.meta.dirname, "..", "orchestrator_judgement", "goal_instructions.md"), "utf8")).toContain("restart_team_lead");
	});
});
