// The live run of slice 2. The board host runs on this machine. The team lead is a real `pi --mode rpc` in bubblewrap on the second machine,
// started with `teamLeadArgv` through pi-env `openProcess`. Each `board` dialog goes through `answerBoardDialog`. See run.md.
// Env: PROBE_MACHINE (ssh name, default lightning), PROBE_MACHINE_USER, PROBE_MODEL (provider/model of the team lead).
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type { CodingHarnessAdapter } from "../../../hosts/durable/coding_harness/coding_harness.ts";
import { type LaunchOptions, teamLeadArgv } from "../../../hosts/durable/secret_sharing/team_lead_launch.ts";
import { teamLeadAgentDir } from "../../../hosts/durable/team_lead_sandbox/team_lead_sandbox.ts";
import { openBoardFamilyHost } from "../board_family_host.ts";
import { longPost, postReplyRead, steerDuringDialog, subAgent } from "./lead_run_board_steps.ts";
import { compareBwrap } from "./lead_run_bwrap_check.ts";
import { machineOf, makeRunFolder, MODEL, ssh, VISION } from "./lead_run_folder.ts";
import { hostDeath } from "./lead_run_host_death.ts";
import { note, startLog } from "./lead_run_log.ts";
import { openLead } from "./lead_run_pi.ts";

const run = promisify(execFile);
const EXTENSION = fileURLToPath(new URL("../../../team_lead_extension/priority-board.ts", import.meta.url));

/** The two file steps that the launch needs on the team lead machine. */
export type LeadMachine = { run(argv: string[]): Promise<void>; write(path: string, content: string): Promise<void> };

const thisMachine: LeadMachine = {
	run: async (argv) => void (await run(argv[0]!, argv.slice(1))),
	write: async (path, content) => writeFileSync(path, content),
};

export type LeadLaunch = LaunchOptions & { names: string[]; sessionFile: string; workDir: string; codingHarness: CodingHarnessAdapter };

/**
 * Put the board extension into the agent folder of the lead, and give the argv that `teamLeadArgv` gives. The launch script copies the
 * template only into a folder that does not exist, so this step makes that copy first.
 */
export async function prepareSandboxedLead(o: LeadLaunch, machine: LeadMachine = thisMachine): Promise<string[]> {
	if (o.sandbox === undefined) throw new Error("the board extension needs a sandboxed lead: only that one has its own agent folder");
	const agentDir = teamLeadAgentDir(o.sessionFile);
	const script = 'set -e; if [ ! -d "$2" ]; then mkdir -p "$2"; cp -R "$1/." "$2/"; fi; mkdir -p "$2/extensions"';
	await machine.run(["sh", "-c", script, "sh", o.sandbox.agentTemplateDir, agentDir]);
	await machine.write(posix.join(agentDir, "extensions", "priority-board.ts"), readFileSync(EXTENSION, "utf8"));
	return teamLeadArgv(o);
}

async function main(): Promise<void> {
	startLog();
	const root = `${VISION}/board-seat-slice2-${Date.now()}`;
	note(`run folder ${root} model ${MODEL}`);
	const runFolder = await makeRunFolder(root);
	const host = await openBoardFamilyHost({ storeFile: join(await mkdtemp(join(tmpdir(), "board-lead-")), "store.sqlite"), leadIds: ["alpha", "beta"] });
	try {
		const argv = await prepareSandboxedLead(runFolder.launch, machineOf(runFolder.env));
		const lead = await openLead(runFolder, host, argv);
		await compareBwrap(runFolder, argv);
		const threadId = await postReplyRead(lead, host);
		await longPost(lead, host, threadId);
		await steerDuringDialog(lead, threadId);
		await subAgent(lead, runFolder);
		lead.child.closeStdin();
		await Promise.race([lead.child.exited.catch(() => undefined), sleep(10_000, undefined, { ref: false })]);
		lead.child.close();
		await hostDeath(runFolder);
	} finally {
		await host.close();
		await ssh(`pkill -f '[b]oard-seat-slice2' || true`);
	}
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
	await main();
	process.exit(0);
}
