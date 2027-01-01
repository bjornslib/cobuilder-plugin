// A live host that persists a provider recovery wait and dies by SIGKILL before the timer fires.
// Run with: node killable_recovery_host.ts <storeFile> <configFile> <sessionFile>. Prints ARMED before SIGKILL.
import { appendFileSync, readFileSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { createRpcTeamLeadRoute } from "../stop_delivery/rpc_team_lead_route.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine, modelTable } from "../test_support/fake_team_lead_machine.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { textsOf, waitUntil } from "../test_support/transcript_reader.ts";

const [storeFile, configFile, sessionFile] = process.argv.slice(2) as [string, string, string];
const line = (value: unknown) => `${JSON.stringify(value)}\n`;
const ran = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" });

const opened: { emit(text: string): void }[] = [];
const open = async (_connection: object, options: { onStdout(bytes: Uint8Array): void }) => {
	const proc = {
		write: () => {},
		closeStdin: () => {},
		close: () => {},
		exited: new Promise<number>(() => {}),
		emit: (text: string) => options.onStdout(Buffer.from(text)),
	};
	opened.push(proc);
	return proc;
};

const readText = () => readFileSync(sessionFile, "utf8");
const ports: ProcessPort = {
	async run(argv) {
		if (sessionReadOf(argv) !== undefined) return ran(readText());
		if (!argv.includes("read")) return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
		const text = readText();
		return ran(JSON.stringify({ session_id: "lead-session", leaf_id: piSession.newestLeafId(text), brief: "none", status: "open", needs_human: false, priority: "P2", steps: [], abstain: null }));
	},
};

const machine = fakeTeamLeadMachine("/work/box", {}, open, false, {
	run: async (argv) => (sessionReadOf(argv) !== undefined ? ran(readText()) : argv.includes("--list-models") ? ran(modelTable(["nvidia/nemotron", "openrouter/deepseek"])) : undefined),
});

let armed = false;
const host = await startOversightHost({
	storeFile,
	configFile,
	model: SCRIPTED_MODEL,
	models: gatedModel().models,
	route: createRpcTeamLeadRoute({ machine, codingHarness: piHarness, sessionDir: dirname(sessionFile) }),
	ports,
	notifier: (await fakeNotifier(storeFile)).notifier,
	recoveryTimer: () => {
		armed = true;
		return () => {};
	},
});

await host.startTeamLead("Fix the reader queue");
const proc = opened.at(-1)!;
proc.emit(line({ type: "agent_start" }));
appendFileSync(sessionFile, line({ type: "message", id: "m1", timestamp: new Date().toISOString(), message: { role: "assistant", content: [], stopReason: "error", errorMessage: '429 {"title":"Too Many Requests"}' } }));
proc.emit(line({ type: "agent_settled" }));

const ready = await waitUntil(
	async () => armed && (await textsOf(host.harness, host.orchestratorId, "user")).length >= 1 && host.teamLeads()[0]?.reading?.state === "not read",
	(ok) => ok,
	10_000,
);
if (ready) {
	writeSync(1, "ARMED\n");
	process.kill(process.pid, "SIGKILL");
}
process.exit(3);
