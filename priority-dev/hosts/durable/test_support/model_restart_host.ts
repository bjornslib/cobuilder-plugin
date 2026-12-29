// A live host that starts one team lead on openrouter/first/model through the real route, then dies by SIGKILL. Run with: node model_restart_host.ts <storeFile>
import { boardModel } from "../orchestrator_board/board_scene.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { createRpcTeamLeadRoute } from "../stop_delivery/rpc_team_lead_route.ts";
import { fakeNotifier } from "./attention_modules.ts";
import { fakeTeamLeadMachine } from "./fake_team_lead_machine.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeProcessPort } from "./process_port.ts";
import { SCRIPTED_MODEL } from "./scripted_model.ts";

const [storeFile] = process.argv.slice(2) as [string];
// A team lead process that takes each line and never ends. No program starts.
const open = async () => ({ write: () => {}, closeStdin: () => {}, close: () => {}, exited: new Promise<number>(() => {}) });
const host = await startOversightHost({
	storeFile,
	model: SCRIPTED_MODEL,
	models: boardModel().models,
	route: createRpcTeamLeadRoute({ machine: fakeTeamLeadMachine("/work/box", {}, open), codingHarness: piHarness, model: "openrouter/first/model", sessionDir: "/tmp/priority-dev/sessions" }),
	ports: fakeProcessPort({}, {}).port,
	notifier: (await fakeNotifier(storeFile)).notifier,
} as Parameters<typeof startOversightHost>[0]);

const { childId } = await host.startTeamLead("Fix the reader");
console.log(`CHILD ${childId}`);
process.kill(process.pid, "SIGKILL");
