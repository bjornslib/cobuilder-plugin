// Kill a board host at each kill point, restart it twice, and print what the store and the board hold.
// Run with: node board_runs/host_kill_run.ts [dir]
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createRegistry, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createBoard } from "@howaboua/pi-durable-board";
import type { KillPoint } from "../board_family_contract.ts";
import { openBoardFamilyHost } from "../board_family_host.ts";
import { boardPosts, SeatDoc } from "../board_seats.ts";
import { bridgeModel } from "../bridge_model.ts";

const POINTS: KillPoint[] = ["queued", "before-commit", "after-commit"];
const LEAD = "alpha";
const open = (storeFile: string) => openBoardFamilyHost({ storeFile, leadIds: [LEAD] });

/**
 * The child host: a seed post, then the reply `first`, killed at `point`. For `queued`, `first` is held
 * before its commit and the host dies once `second` is stored. Exit code 3: the point was not reached.
 */
async function runChild(storeFile: string, point: KillPoint): Promise<void> {
	const held = Promise.withResolvers<void>();
	const die = () => void process.kill(process.pid, "SIGKILL");
	const host = await openBoardFamilyHost({
		storeFile,
		leadIds: [LEAD],
		at: (reached, requestId) => {
			if (point !== "queued") {
				if (requestId === "first" && reached === point) die();
			} else if (requestId === "first" && reached === "before-commit") {
				held.resolve();
				return new Promise<void>(() => {});
			} else if (requestId === "second" && reached === "queued") die();
		},
	});
	await host.callBoard(LEAD, "seed", { action: "post", new_channel_name: "blockers", text: "seed" });
	const thread_id = (await host.boardPosts())[0]!.threadId;
	setTimeout(() => process.exit(3), 15_000);
	const first = host.callBoard(LEAD, "first", { action: "reply", thread_id, text: "first" });
	if (point === "queued") {
		await held.promise;
		await host.callBoard(LEAD, "second", { action: "reply", thread_id, text: "second" });
	} else await first;
	process.exit(3);
}

async function killAt(storeFile: string, point: KillPoint): Promise<void> {
	const child = spawn(process.execPath, [import.meta.filename, "--child", storeFile, point], { stdio: ["ignore", "inherit", "inherit"], timeout: 30_000 });
	const [code, signal] = await new Promise<[number | null, string | null]>((resolve) => child.once("close", (...end) => resolve(end)));
	if (signal !== "SIGKILL") throw new Error(`the host did not reach "${point}" (exit ${code}, signal ${signal})`);
}

/** Durable alone on a killed host's store, with no restart write: does the open seat turn run again? */
async function probeOpenTurn(storeFile: string): Promise<{ afterLoad: number; afterResume: number }> {
	const storage = await openNodeSqliteStorage(storeFile);
	const board = createBoard({ summary: false });
	const registry = createRegistry();
	registry.install(board.extension);
	const harness = await Harness.open(storage, { models: bridgeModel().models, registry }, BACKGROUND_CONTEXT);
	board.bind(harness, storage);
	const root = await harness.root(BACKGROUND_CONTEXT);
	const seatId = (await harness.snapshot(SeatDoc, BACKGROUND_CONTEXT))!.seats[LEAD]!;
	const seat = (await harness.conversation(seatId, BACKGROUND_CONTEXT))!;
	const posts = async () => (await boardPosts({ storage, orchestratorId: root.id })).filter((post) => post.text === "first").length;
	await pause(1000);
	const afterLoad = await posts();
	await seat.waitForIdle(BACKGROUND_CONTEXT);
	const afterResume = await posts();
	await harness.close(BACKGROUND_CONTEXT);
	board.unbind(harness);
	await storage.close(BACKGROUND_CONTEXT);
	return { afterLoad, afterResume };
}

/** Two restarts of a killed store. A new call after the first one loads the seat, so an open turn would have run. */
async function restartTwice(storeFile: string) {
	const restarted = await open(storeFile);
	const states = await restarted.seatCalls();
	const after = await restarted.callBoard(LEAD, "after-restart", { action: "post", new_channel_name: "later", text: "after" });
	if (!after.ok) throw new Error(`the restarted seat failed: ${after.reason}`);
	await restarted.close();

	const again = await open(storeFile);
	const posts = await again.boardPosts();
	const outcomes = await again.pendingOutcomes(LEAD);
	await again.close();
	// The request id of each reply is its post text.
	return states
		.filter((call) => call.requestId === "first" || call.requestId === "second")
		.map(({ requestId, state }) => ({
			requestId,
			stateAfterRestart: state,
			postsAfterSecondRestart: posts.filter((post) => post.text === requestId).length,
			outcomes: outcomes.filter((outcome) => outcome.request_id === requestId).map((outcome) => outcome.outcome),
		}));
}

export async function runHostKill({ dir }: { dir: string }) {
	const kills = [];
	let probe: { afterLoad: number; afterResume: number } | undefined;
	for (const point of POINTS) {
		const storeDir = join(dir, point);
		await mkdir(storeDir, { recursive: true });
		const storeFile = join(storeDir, "store.sqlite");
		await killAt(storeFile, point);
		if (point === "before-commit") {
			// The probe works on a copy, so the host below still restarts the store as the kill left it.
			await cp(storeDir, `${storeDir}-probe`, { recursive: true });
			probe = await probeOpenTurn(join(`${storeDir}-probe`, "store.sqlite"));
		}
		kills.push({ point, calls: await restartTwice(storeFile) });
	}
	return {
		kills,
		durableResumesOpenTurn: probe!.afterResume > 0,
		openTurnHandling:
			`Without the restart write, the killed call had ${probe!.afterLoad} post(s) 1 s after harness.conversation(id), ` +
			`and ${probe!.afterResume} after conversation.waitForIdle. The host marks each open seat task with harness.abortTask ` +
			"before scheduling starts, then calls conversation.abort and waits for the abort handlers.",
	};
}

if (import.meta.main) {
	const [first, storeFile, point] = process.argv.slice(2);
	if (first === "--child") await runChild(storeFile!, point as KillPoint);
	else console.log(JSON.stringify(await runHostKill({ dir: first ?? (await mkdtemp(join(tmpdir(), "board-kill-run-"))) }), null, 2));
}
