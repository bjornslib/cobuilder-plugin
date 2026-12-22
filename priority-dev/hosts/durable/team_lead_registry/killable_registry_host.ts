// A live host that starts one team lead and dies by SIGKILL during a board reply of that lead. Run with: node killable_registry_host.ts <storeFile>
// The kill comes when the reply reaches its seat, so the reply is stored as running and never posts. Exit code 3: the kill point was never reached.
import { boardModel } from "../orchestrator_board/board_scene.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";

const [storeFile] = process.argv.slice(2) as [string];
let board: TeamLeadBoard | undefined;
const startOversightHost = await loadStartOversightHost();
const host = await startOversightHost({
	storeFile,
	model: SCRIPTED_MODEL,
	models: boardModel().models,
	route: { ...fakeRoute().route, onBoard: (next: TeamLeadBoard) => void (board = next) },
	ports: fakeProcessPort({}, {}).port,
	notifier: (await fakeNotifier(storeFile)).notifier,
	now: () => 111,
} as Parameters<typeof startOversightHost>[0]);

const { childId } = await host.startTeamLead("Fix the reader");
const seeded = await board!.callBoard(childId, "seed", { action: "post", new_channel_name: "findings", text: "seed" });
if (!seeded.ok) throw new Error(seeded.reason);
const listed = await board!.callBoard(childId, "list", { action: "list_threads", channel_name: "findings" });
const threadId = listed.ok ? /\\"thread_id\\":\\"([^\\"]+)/.exec(listed.text)?.[1] : undefined;
if (threadId === undefined) throw new Error("The seed gave no thread");
console.log(`THREAD ${threadId}`);

host.harness.conversation = (async () => {
	process.kill(process.pid, "SIGKILL");
	return new Promise(() => {});
}) as typeof host.harness.conversation;
await board!.callBoard(childId, "lost", { action: "reply", thread_id: threadId, text: "lost" });
process.exit(3);
