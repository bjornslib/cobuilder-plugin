// A live host that dies by SIGKILL just after the input of a stop is admitted, while the post of that stop hangs.
// Run with: node killable_stop_host.ts <storeFile>. It prints ADMITTED before it dies. Exit code 3: the stop did not arrive.
import { writeSync } from "node:fs";
import { stopScene } from "../test_support/stop_first_scene.ts";

const run = await stopScene("scripted", false, process.argv[2]).open();
const { harness } = run.host;
const conversationOf = harness.conversation.bind(harness);
// The setup of the lead thread never ends, so no post of this host gets into it.
harness.conversation = async (...args) => {
	const conversation = await conversationOf(...args);
	if (conversation === undefined) return conversation;
	const submit = conversation.submit.bind(conversation);
	conversation.submit = ((input, context) => (String(input.requestId).startsWith("lead-thread:") ? new Promise(() => {}) : submit(input, context))) as typeof conversation.submit;
	return conversation;
};
run.stop("m1", { mark: "one" });
if ((await run.arrived(1)).length === 1) {
	writeSync(1, "ADMITTED\n");
	process.kill(process.pid, "SIGKILL");
}
process.exit(3);
