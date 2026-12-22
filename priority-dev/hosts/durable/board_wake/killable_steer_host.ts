// A live host that dies by SIGKILL after it steered a team lead. Run with: node killable_steer_host.ts <storeFile>
// team-lead-7 makes one post that names team-lead-8. The host dies after the first COMMIT that follows the steer,
// or one second after the steer when no COMMIT follows. It prints each steer. Exit code 3: no steer was sent.
import { writeSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { LEADS, startSteerHost } from "./steer_scene.ts";
import { testClock } from "./wake_host.ts";

const die = () => process.kill(process.pid, "SIGKILL");
let steered = false;
const exec = DatabaseSync.prototype.exec;
DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string) {
	exec.call(this, sql);
	if (steered && sql === "COMMIT") die();
};

const clock = testClock();
const host = await startSteerHost(process.argv[2]!, clock, {
	sent: (steer) => {
		writeSync(1, `STEER ${JSON.stringify(steer)}\n`);
		steered = true;
		setTimeout(die, 1000);
	},
});
await host.call(LEADS[0], { action: "post", new_channel_name: "findings", text: "survives the kill", agents_to_notify: [host.addresses[LEADS[1]]!] });
for (let i = 0; i < 100; i++) {
	clock.advance(i === 0 ? 5000 : 0);
	await new Promise((resolve) => setTimeout(resolve, 100));
}
console.error("No steer was sent");
process.exit(3);
