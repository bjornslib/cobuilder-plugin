// A board host that SIGKILLs itself at a named kill point. Run with: node killable_board_process.ts <storeFile> <scenario>
// It posts one seed thread, then replies to it with the call `first` (text "first").
//   before-commit  killed when `first` reaches the point before its Durable commit
//   after-commit   killed when `first` is committed and not yet `done`
//   queued         `first` is held before its commit; killed when `second` (text "second") is stored as queued
// If the kill point is never reached, the process exits with code 3.
import { openBoardFamilyHost } from "../board_family_host.ts";
import type { OpenSeatCallHost } from "./seat_call_modules.ts";

const [storeFile, scenario] = process.argv.slice(2);
const open = openBoardFamilyHost as unknown as OpenSeatCallHost;

const die = () => process.kill(process.pid, "SIGKILL");
const held = Promise.withResolvers<void>();

const host = await open({
	storeFile: storeFile!,
	leadIds: ["alpha"],
	at: (point, requestId) => {
		if (scenario === "queued") {
			if (requestId === "first" && point === "before-commit") {
				held.resolve();
				return new Promise<void>(() => {});
			}
			if (requestId === "second" && point === "queued") die();
		} else if (requestId === "first" && point === scenario) die();
	},
});

await host.callBoard("alpha", "seed", { action: "post", new_channel_name: "blockers", text: "seed" });
const thread_id = (await host.boardPosts())[0]!.threadId;
setTimeout(() => process.exit(3), 15_000);
const first = host.callBoard("alpha", "first", { action: "reply", thread_id, text: "first" });
if (scenario === "queued") {
	await held.promise;
	await host.callBoard("alpha", "second", { action: "reply", thread_id, text: "second" });
} else await first;
process.exit(3);
