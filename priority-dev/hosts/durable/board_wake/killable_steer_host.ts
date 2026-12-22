// A live host that dies by SIGKILL inside the send of a lead steer. Run with: node killable_steer_host.ts <storeFile> <poster>
//   lead          team-lead-7 makes one post that names team-lead-8
//   orchestrator  the orchestrator makes that post by `board_post`; the steer goes out before the call has its result,
//                 so the next host runs the call again
// It prints each steer. Exit code 3: no steer was sent.
import { writeSync } from "node:fs";
import { LEADS, startSteerHost } from "./steer_scene.ts";
import { testClock } from "./wake_host.ts";

const [storeFile, poster] = process.argv.slice(2) as [string, "lead" | "orchestrator"];
const clock = testClock();
const host = await startSteerHost(
	storeFile,
	// A timer that is due now runs at once, so no work of the poster comes between the post and the send.
	{ ...clock, setTimer: (run, ms) => (ms === 0 ? (void run(), () => {}) : clock.setTimer(run, ms)) },
	{
		sent: (steer) => {
			writeSync(1, `STEER ${JSON.stringify(steer)}\n`);
			process.kill(process.pid, "SIGKILL");
		},
	},
);
const post = { text: "survives the kill", agents_to_notify: [host.addresses[LEADS[1]]!] };
if (poster === "lead") await host.call(LEADS[0], { action: "post", new_channel_name: "findings", ...post });
else {
	await host.call(LEADS[0], { action: "post", new_channel_name: "findings", text: "seed" });
	await host.orchestratorPost({ action: "post", channel_name: "findings", ...post });
}
await new Promise((resolve) => setTimeout(resolve, 10_000));
console.error("No steer was sent");
process.exit(3);
