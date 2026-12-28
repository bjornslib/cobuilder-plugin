import { spawn } from "node:child_process";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import { describe, expect, it } from "vitest";
import { exportOf } from "../test_support/host_modules.ts";
import { LEAD_A, type SeatHost, startSeatHost, storeFile } from "./seat_scene.ts";

// Slice 28 of priority-dev-board: a host restart posts a raised blocker at most once, and keeps who raised it.

const UNKNOWN = "outcome unknown: the host restarted during the call";
const TIMEOUT = 90_000;
const SCRIPT = join(import.meta.dirname, "killable_seat_host.ts");
// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

/** A new host on a store whose host died by SIGKILL during the `raise_blocker` call `blocker` of team-lead-7. */
async function restartedAfter(point: "blocker-before-commit" | "blocker-after-commit"): Promise<SeatHost> {
	const store = storeFile();
	const child = spawn(process.execPath, ["--import", RESOLVE_TS, SCRIPT, store, point], { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	const closed = Promise.withResolvers<NodeJS.Signals | null>();
	child.once("close", (_code, ended) => closed.resolve(ended));
	expect(await closed.promise, output).toBe("SIGKILL");
	return startSeatHost(store);
}

/** A call that runs in the seat after the restart, so an open turn of the earlier host would have run before it. */
async function nextCall(h: SeatHost) {
	const result = await h.call(LEAD_A, { action: "help" });
	expect(result).toMatchObject({ v: 1, ok: true });
	return result;
}

async function raisedThreads(h: SeatHost) {
	const storage = await openNodeSqliteStorage(h.storeFile);
	const threads = await readSavedThreads(storage, Number(h.orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	await storage.close(BACKGROUND_CONTEXT);
	return threads.filter((thread) => thread.posts.some((post) => post.text.includes("KILLED-BLOCKER")));
}

const interrupted = [{ request_id: "blocker", action: "raise_blocker", outcome: UNKNOWN }];

describe("a host kill during raise_blocker", () => {
	it("after the board commit: the thread stays once, and the host still knows who raised it", { timeout: TIMEOUT }, async () => {
		const h = await restartedAfter("blocker-after-commit");
		expect((await nextCall(h)).pending_outcomes).toMatchObject(interrupted);
		const threads = await raisedThreads(h);
		expect(threads.map((thread) => thread.posts.length)).toEqual([1]);
		const raiser = await exportOf<(harness: Harness, threadId: string) => Promise<string | undefined>>("../team_lead_board/blocker_threads.ts", "blockerRaiser");
		expect(await raiser(h.harness, threads[0]!.threadId)).toBe(LEAD_A);
	});

	it("before the board commit: the blocker never posts, and the next call of the lead names it as outcome unknown", { timeout: TIMEOUT }, async () => {
		const h = await restartedAfter("blocker-before-commit");
		expect((await nextCall(h)).pending_outcomes).toMatchObject(interrupted);
		expect(await raisedThreads(h)).toEqual([]);
	});
});
