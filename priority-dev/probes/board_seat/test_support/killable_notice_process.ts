// A board host that SIGKILLs itself. Run with: node killable_notice_process.ts <storeFile> <scenario>
//   interrupt            seeds one thread, then dies with `first` (alpha) and `third` (beta) in-flight and `second` (alpha) queued
//   after-restart-write  dies in the open of the next host, at this kill point
//   after-orchestrator-send  the same, at this kill point
//   before-response      one dialog call of alpha; dies before the response line is written
//   after-response       one dialog call of alpha; dies after the line is in <storeFile>.stdin and before the host can mark it
// If the kill is never reached, the process exits with code 3.
import { appendFileSync } from "node:fs";
import { openBoardFamilyHost } from "../board_family_host.ts";
import { answerBoardDialog } from "../pi_dialog_answer.ts";

const [storeFile, scenario] = process.argv.slice(2) as [string, string];
const die = () => process.kill(process.pid, "SIGKILL");
const reached: Record<string, PromiseWithResolvers<void>> = { first: Promise.withResolvers(), third: Promise.withResolvers() };
setTimeout(() => process.exit(3), 20_000);

const open = openBoardFamilyHost as unknown as (o: {
	storeFile: string;
	leadIds: string[];
	at: (point: string, requestId: string) => void | Promise<void>;
}) => ReturnType<typeof openBoardFamilyHost>;

const host = await open({
	storeFile,
	leadIds: ["alpha", "beta"],
	at: (point, requestId) => {
		if (point === scenario) die();
		if (scenario !== "interrupt") return;
		if (point === "queued" && requestId === "second") die();
		if (point === "before-commit" && requestId in reached) {
			reached[requestId]!.resolve();
			return new Promise<void>(() => {});
		}
	},
});

if (scenario === "interrupt") {
	await host.callBoard("alpha", "seed", { action: "post", new_channel_name: "blockers", text: "seed" });
	const thread_id = (await host.boardPosts())[0]!.threadId;
	void host.callBoard("alpha", "first", { action: "reply", thread_id, text: "first" });
	await reached.first!.promise;
	void host.callBoard("beta", "third", { action: "reply", thread_id, text: "third" });
	await reached.third!.promise;
	await host.callBoard("alpha", "second", { action: "reply", thread_id: "x</board-pending>", text: "second" });
} else if (scenario === "before-response" || scenario === "after-response") {
	const event = {
		type: "extension_ui_request",
		id: "killed-response",
		method: "editor",
		title: "priority-board",
		prefill: JSON.stringify({ v: 1, args: { action: "get_channels" } }),
	};
	await answerBoardDialog(event, host, "alpha", (line) => {
		if (scenario === "after-response") appendFileSync(`${storeFile}.stdin`, line);
		die();
		return new Promise<void>(() => {});
	});
}
process.exit(3);
