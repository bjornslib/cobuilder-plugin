// A live host that dies by SIGKILL while team-lead-8 waits on the engineer. Run with: node killable_waiting_host.ts <storeFile> <mode>
// Mode "read": team-lead-8 stops with needs_human true, and the host dies when the stop handler is done.
// Mode "reading": the read of the stop hangs, team-lead-7 makes one post that names team-lead-8, and the host dies.
// It prints each steer.
import { writeSync } from "node:fs";
import { LEADS } from "./steer_scene.ts";
import { NEEDS_HUMAN, startWaitingHost } from "./waiting_scene.ts";
import { testClock } from "./wake_host.ts";

const [storeFile, mode] = process.argv.slice(2) as [string, "read" | "reading"];
const clock = testClock();
let reading = false;
const host = await startWaitingHost(storeFile, clock, { reading: () => void (reading = true) });
const pause = () => new Promise((resolve) => setTimeout(resolve, 100));
if (mode === "read") {
	await host.stop(LEADS[1], NEEDS_HUMAN);
} else {
	void host.stop(LEADS[1], "hang");
	for (let i = 0; i < 100 && !reading; i++) await pause();
	await host.call(LEADS[0], { action: "post", new_channel_name: "findings", text: "held by the read", agents_to_notify: [host.addresses[LEADS[1]]!] });
	for (let i = 0; i < 10; i++) {
		clock.advance(i === 0 ? 5000 : 0);
		await pause();
	}
}
for (const steer of host.steers) writeSync(1, `STEER ${JSON.stringify(steer)}\n`);
writeSync(1, "DYING\n");
process.kill(process.pid, "SIGKILL");
