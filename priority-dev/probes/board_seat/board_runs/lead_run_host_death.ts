// Step (e) of the live run: the host process dies while a dialog is open. This file is also the script of the host process that is killed.
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { teamLeadArgv } from "../../../hosts/durable/secret_sharing/team_lead_launch.ts";
import { remoteEnv } from "../../remote_coding/durable_lead_remote_tools.ts";
import { leadLaunch, MACHINE, type RunFolder, ssh } from "./lead_run_folder.ts";
import { note } from "./lead_run_log.ts";
import { startPi, TURN_MS } from "./lead_run_pi.ts";

const DIE_PROMPT = 'Call the board tool once with action "help". Then answer "done".';

/** The host process of (e): it starts Pi, waits for the dialog, says so, and never answers. The parent kills it. */
async function dyingHost(root: string): Promise<void> {
	const launch = leadLaunch(root, "alpha");
	const env = remoteEnv(MACHINE);
	const pi = await startPi(env, launch.workDir, teamLeadArgv(launch), (event) => {
		if (event.type === "extension_ui_request" && event.method === "editor") process.stdout.write(`DIALOG ${String(event.id)}\n`);
	});
	pi.send({ type: "prompt", message: DIE_PROMPT });
	await sleep(TURN_MS);
	process.exit(1);
}

/** (e) kill the host process while a dialog is open, then watch Pi and its session file from a fresh ssh. */
export async function hostDeath(runFolder: RunFolder): Promise<void> {
	const child = spawn(process.execPath, [fileURLToPath(import.meta.url), runFolder.root], { stdio: ["ignore", "pipe", "inherit"] });
	let output = "";
	const dialog = await new Promise<string | undefined>((resolve) => {
		child.stdout.on("data", (chunk) => {
			output += String(chunk);
			const match = /^DIALOG (\S+)$/m.exec(output);
			if (match) resolve(match[1]);
		});
		child.on("exit", () => resolve(undefined));
	});
	if (dialog === undefined) return note("e no dialog opened before the host process ended");
	const pattern = "[a]lpha/session/alpha.jsonl";
	const count = `pgrep -fc '${pattern}' || true`;
	note(`e dialog ${dialog} is open; processes of this lead: ${(await ssh(count)).trim()}; killing the host process (SIGKILL)`);
	const killed = performance.now();
	child.kill("SIGKILL");
	const watch = await ssh(`for i in $(seq 180); do [ "$(${count})" = 0 ] && { echo gone; exit 0; }; sleep 0.5; done; echo still-running`);
	note(`e Pi after the host death: ${watch.trim()} after ${((performance.now() - killed) / 1000).toFixed(1)} s`);
	const tail = await ssh(`tail -n 3 ${runFolder.launch.sessionFile} | cut -c1-600`);
	for (const line of tail.trim().split("\n")) note(`e session file tail ${line}`);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) await dyingHost(process.argv[2]!);
