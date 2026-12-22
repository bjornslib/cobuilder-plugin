// A live host that dies by SIGKILL. Run with: node killable_post_host.ts <storeFile> <scenario> [before-commit|after-commit]
// It seeds one thread, then runs one scenario on the real host:
//   tool         the orchestrator calls `board_post` once, and the process kills itself at the kill point of the board commit
//   allow-press  a post is held, the engineer presses Allow, and the process kills itself at the kill point of the board commit
//   held         a post is held; the process prints READY and waits to be killed
//   denied       a post is held and denied; the process prints READY and waits to be killed
//   deny-press   a post is held, the engineer presses Deny, and the process kills itself between the Deny commit and the telling
// In the `holding` scenarios the notifier never answers, so the post is held and its item open, but the tool result is not recorded:
//   holding             the process prints READY
//   holding-denied      the engineer presses Deny, then READY
//   holding-allowed     the engineer presses Allow, the press posts, then READY
//   holding-allow-press the engineer presses Allow, and the process kills itself at the kill point of the board commit
// It prints `ITEM <number> <actionHash>` for a held post.
import { DatabaseSync } from "node:sqlite";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { submitText, seedThread } from "./board_scene.ts";
import { attentionItems, startPostHost } from "./post_scene.ts";

const [storeFile, scenario, point] = process.argv.slice(2) as [string, string, string | undefined];

/**
 * Kill this process at the SQLite COMMIT that first holds a new Board mutation receipt: that transaction is the board commit.
 * No host code has a kill point for this, so the hook sits on the database itself.
 */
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
		if (board && point === "before-commit") process.kill(process.pid, "SIGKILL");
		exec.call(this, sql);
		if (board && point === "after-commit") process.kill(process.pid, "SIGKILL");
	};
}

const notified = Promise.withResolvers<void>();
const hang = () => {
	notified.resolve();
	return new Promise<void>(() => {});
};
const h = await startPostHost(storeFile, scenario.startsWith("holding") ? hang : undefined);
const { threadId } = await seedThread(h.harness, h.orchestratorId);
const post = `BOARD_POST ${JSON.stringify({ action: "reply", thread_id: threadId, text: process.env["POST_TEXT"] })}`;

/** Stay alive with the store open, for the parent to kill. */
async function ready(): Promise<never> {
	console.log("READY");
	setInterval(() => {}, 1000);
	return new Promise<never>(() => {});
}

if (scenario === "tool") {
	armKill();
	await submitText(h.harness, h.orchestratorId, post);
} else {
	await h.policy.setAnswers(false, "engineer");
	const turn = submitText(h.harness, h.orchestratorId, post);
	await (scenario.startsWith("holding") ? notified.promise : turn);
	const item = attentionItems(h).find((found) => found.childId === undefined) as { number: number; actionHash: string } | undefined;
	if (item === undefined) throw new Error("The call held no post");
	console.log(`ITEM ${item.number} ${item.actionHash}`);
	const press = (decision: "allow" | "deny") => pressItem(h.host as unknown as Parameters<typeof pressItem>[0], item.actionHash, decision);
	if (scenario === "allow-press" || scenario === "holding-allow-press") {
		armKill();
		await press("allow");
	} else {
		if (scenario === "deny-press") {
			// The telling is the first use of the conversation after the Deny commit.
			h.harness.conversation = () => process.kill(process.pid, "SIGKILL") as never;
		}
		if (scenario === "denied" || scenario === "deny-press" || scenario === "holding-denied") await press("deny");
		if (scenario === "holding-allowed") await press("allow");
		await ready();
	}
}
console.error(`The kill point ${point} of ${scenario} was never reached`);
process.exit(3);
