// A live host that dies by SIGKILL with a wake input pending. Run with: node killable_wake_host.ts <storeFile> <scenario>
// team-lead-7 makes one post that names /root.
//   before-send  killed while the 5 second window is open, so nothing was sent
//   after-send   killed after the COMMIT that admits the input, before the entry can leave the outbox
// Exit code 3: the kill point was never reached.
import { DatabaseSync } from "node:sqlite";
import { startWakeHost, testClock } from "./wake_host.ts";

const [storeFile, scenario] = process.argv.slice(2) as [string, "before-send" | "after-send"];

/** No host code has a kill point, so the hook sits on the database: the first COMMIT that holds a `board:` submission is the send. */
function armKill(): void {
	const exec = DatabaseSync.prototype.exec;
	DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string) {
		exec.call(this, sql);
		if (sql === "COMMIT" && (this.prepare("SELECT COUNT(*) AS n FROM submissions WHERE request_id LIKE 'board:%'").get() as { n: number }).n > 0) process.kill(process.pid, "SIGKILL");
	};
}

const clock = testClock();
const host = await startWakeHost(storeFile, clock);
await host.call("team-lead-7", { action: "post", new_channel_name: "findings", text: "survives the kill", agents_to_notify: ["/root"] });
if (scenario === "before-send") process.kill(process.pid, "SIGKILL");
armKill();
for (let i = 0; i < 100; i++) {
	clock.advance(i === 0 ? 5000 : 0);
	await new Promise((resolve) => setTimeout(resolve, 100));
}
console.error(`The kill point of ${scenario} was never reached`);
process.exit(3);
