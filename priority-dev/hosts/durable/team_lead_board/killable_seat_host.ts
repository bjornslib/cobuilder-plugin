// A live host that dies by SIGKILL during a board call of a team lead. Run with: node killable_seat_host.ts <storeFile> <scenario>
// team-lead-7 posts one thread and team-lead-8 reads it. Then team-lead-7 makes the reply `first` to it.
//   before-commit  killed before the Board commit of `first`
//   after-commit   killed after the Board commit of `first`, before the call can be stored as `done`
//   queued         the reply `second` waits behind `first`; killed before the Board commit of `first`
// Exit code 3: the kill point was never reached.
import { DatabaseSync } from "node:sqlite";
import { boardModel } from "../orchestrator_board/board_scene.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import type { TeamLeadBoard } from "./team_lead_board_contract.ts";

const [storeFile, scenario] = process.argv.slice(2) as [string, "before-commit" | "after-commit" | "queued"];

/** The SQLite COMMIT that first holds a new Board mutation receipt is the board commit. No host code has a kill point, so the hook sits on the database. */
function armKill(): void {
	const receipts = (db: DatabaseSync) => (db.prepare("SELECT COUNT(*) AS n FROM documents WHERE kind = 'howaboua.agents.board.mutation'").get() as { n: number }).n;
	const exec = DatabaseSync.prototype.exec;
	let baseline: number | undefined;
	DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string) {
		if (sql.startsWith("BEGIN")) {
			exec.call(this, sql);
			baseline ??= receipts(this);
			return;
		}
		const board = sql === "COMMIT" && baseline !== undefined && receipts(this) > baseline;
		if (board && scenario !== "after-commit") process.kill(process.pid, "SIGKILL");
		exec.call(this, sql);
		if (board && scenario === "after-commit") process.kill(process.pid, "SIGKILL");
	};
}

let board: TeamLeadBoard | undefined;
const startOversightHost = await loadStartOversightHost();
await startOversightHost({
	storeFile,
	model: SCRIPTED_MODEL,
	models: boardModel().models,
	route: { ...fakeRoute().route, onBoard: (next: TeamLeadBoard) => void (board = next) },
	ports: fakeProcessPort({}, {}).port,
	notifier: (await fakeNotifier(storeFile)).notifier,
} as Parameters<typeof startOversightHost>[0]);

async function done(childId: string, dialogId: string, args: Record<string, unknown>): Promise<string> {
	const result = await board!.callBoard(childId, dialogId, args);
	if (!result.ok) throw new Error(result.reason);
	return result.text;
}

await done("team-lead-7", "seed", { action: "post", new_channel_name: "findings", text: "seed" });
const listed = await done("team-lead-8", "seed-list", { action: "list_threads", channel_name: "findings" });
const threadId = /\\"thread_id\\":\\"([^\\"]+)/.exec(listed)?.[1];
if (threadId === undefined) throw new Error(`No thread id in ${listed}`);
console.log(`THREAD ${threadId}`);

armKill();
const reply = (dialogId: string) => board!.callBoard("team-lead-7", dialogId, { action: "reply", thread_id: threadId, text: dialogId });
// Both calls arrive in the same tick, so `second` waits behind `first`.
await Promise.all(scenario === "queued" ? [reply("first"), reply("second")] : [reply("first")]);
console.error(`The kill point of ${scenario} was never reached`);
process.exit(3);
