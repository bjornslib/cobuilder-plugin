// A live host that dies by SIGKILL with many messages for a busy orchestrator. Run with: node killable_many_host.ts <storeFile> <scenario> <count> [characters of each post]
//   waiting     killed while the turn is still open and every message waits
//   after-send  killed after the COMMIT that admits the first wake input, before its entries can leave the outbox
// It prints `THREADS <json>`, the thread of each post. Exit code 3: the kill point was never reached.
import { DatabaseSync } from "node:sqlite";
import { holdingModel, holdTurn, longText, postMany } from "./busy_orchestrator.ts";
import { startWakeHost, testClock } from "./wake_host.ts";

const [storeFile, scenario, count, size = "0"] = process.argv.slice(2) as [string, "waiting" | "after-send", string, string?];

/** No host code has a kill point, so the hook sits on the database. */
function armKill(): void {
	const exec = DatabaseSync.prototype.exec;
	DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string) {
		exec.call(this, sql);
		if (sql === "COMMIT" && (this.prepare("SELECT COUNT(*) AS n FROM submissions WHERE request_id LIKE 'board:%'").get() as { n: number }).n > 0) process.kill(process.pid, "SIGKILL");
	};
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 20));
const clock = testClock();
const model = holdingModel();
const host = await startWakeHost(storeFile, clock, { models: model.models });
await holdTurn(host);
await model.held;
const threadOf = await postMany(host, ["team-lead-7", "team-lead-8"], Number(count), 5, () => clock.advance(6000), longText(Number(size)));
process.stdout.write(`THREADS ${JSON.stringify(threadOf)}\n`);
for (let i = 0; i < 20; i++) {
	clock.advance(6000);
	await pause();
}
if (scenario === "waiting") process.kill(process.pid, "SIGKILL");
armKill();
model.release();
for (let i = 0; i < 500; i++) {
	clock.advance(6000);
	await pause();
}
console.error(`The kill point of ${scenario} was never reached`);
process.exit(3);
