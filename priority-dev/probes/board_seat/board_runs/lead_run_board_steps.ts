// The board steps (a) to (d) of the live run.
import { setTimeout as sleep } from "node:timers/promises";
import type { BoardFamilyHost } from "../board_family_contract.ts";
import { type RunFolder, ssh } from "./lead_run_folder.ts";
import { note } from "./lead_run_log.ts";
import type { Lead } from "./lead_run_pi.ts";

const boardRows = async (host: BoardFamilyHost, label: string) => {
	const rows = await host.boardPosts();
	for (const row of rows) note(`${label} board post: thread=${row.threadId} author=${row.author} chars=${row.text.length} text=${JSON.stringify(row.text.slice(0, 80))}`);
	return rows;
};

/** (a) the lead posts, another seat replies, the lead reads the reply. */
export async function postReplyRead(lead: Lead, host: BoardFamilyHost): Promise<string> {
	await lead.turn("a-post", 'Call the board tool once with action "post", new_channel_name "blockers", text "Parser rejects the new format". Then answer "done".');
	const [first] = await boardRows(host, "a");
	if (first === undefined) throw new Error("the lead posted nothing");
	const reply = await host.callBoard("beta", "beta-reply-1", { action: "reply", thread_id: first.threadId, text: "Confirmed on my repo too: build 7731" });
	note(`a beta reply: request id beta-reply-1 thread=${first.threadId} ok=${reply.ok}`);
	await lead.turn("a-read", `Call the board tool once with action "read_thread", thread_id "${first.threadId}". Then answer with the text of the reply in one sentence.`);
	await boardRows(host, "a");
	return first.threadId;
}

/** (b) a post of 8000 characters. */
export async function longPost(lead: Lead, host: BoardFamilyHost, threadId: string): Promise<void> {
	await lead.turn("b-8000", `Call the board tool once with action "reply", thread_id "${threadId}", text "FILL8000" (exactly that word). Then answer "done".`);
	await boardRows(host, "b");
}

/** (c) a steer while a dialog is open. */
export async function steerDuringDialog(lead: Lead, threadId: string): Promise<void> {
	lead.hooks.beforeAnswer = async (dialog) => {
		note(`c dialog ${dialog.id} is open: sending a steer, then holding the answer 8 s`);
		lead.send({ type: "prompt", message: "Also end your answer with the word PINEAPPLE.", streamingBehavior: "steer" });
		await sleep(8000);
	};
	await lead.turn("c-steer", `Call the board tool once with action "read_thread", thread_id "${threadId}". Then answer with the number of posts.`);
	lead.hooks.beforeAnswer = undefined;
}

/** (d) a sub agent of the lead. */
export async function subAgent(lead: Lead, runFolder: RunFolder): Promise<void> {
	await lead.turn(
		"d-subagent",
		'Use the Agent tool to start one general-purpose sub agent in the foreground with this task: "If you have a tool named board, call it once with action help. ' +
			'Then list the names of all the tools you have. If you have no board tool, say NO BOARD TOOL." Then repeat its answer.',
	);
	const seen = await ssh(`cat ${runFolder.launch.workDir}/tools-seen.jsonl`);
	for (const line of seen.trim().split("\n")) note(`d tools-seen ${line}`);
}
