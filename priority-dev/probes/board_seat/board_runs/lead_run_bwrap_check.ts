// Step (g) of the live run: the real bwrap argv of the lead of this slice against that of a lead without it.
import { teamLeadArgv } from "../../../hosts/durable/secret_sharing/team_lead_launch.ts";
import { leadLaunch, type RunFolder, ssh } from "./lead_run_folder.ts";
import { note } from "./lead_run_log.ts";
import { startPi } from "./lead_run_pi.ts";

const bwrapCommandLine = (marker: string) =>
	ssh(`for i in $(seq 60); do p=$(pgrep -f '^bwrap .*${marker}' | head -1); [ -n "$p" ] && { tr '\\0' '\\n' < /proc/$p/cmdline; exit 0; }; sleep 0.5; done; echo none`);

const shown = (argv: string[]) => JSON.stringify(argv.map((part) => (part.startsWith("# Start pi") ? "<team_lead_launch.sh>" : part)));

/** (g) the real bwrap argv of this lead, against a lead that `teamLeadArgv` starts without this slice. */
export async function compareBwrap(runFolder: RunFolder, argv: string[]): Promise<void> {
	note(`g argv of prepareSandboxedLead equals teamLeadArgv: ${JSON.stringify(argv) === JSON.stringify(teamLeadArgv(runFolder.launch))}`);
	note(`g teamLeadArgv ${shown(argv)}`);
	const base = leadLaunch(runFolder.root, "base");
	const pi = await startPi(runFolder.env, base.workDir, teamLeadArgv(base), () => {});
	const [mine, today] = await Promise.all([bwrapCommandLine("alpha/session"), bwrapCommandLine("base/session")]);
	pi.child.close();
	note(`g bwrap with the slice: ${JSON.stringify(mine.trim().split("\n"))}`);
	note(`g bwrap without the slice: ${JSON.stringify(today.trim().split("\n"))}`);
	note(`g bwrap argv equal after the lead name is replaced: ${mine !== "none\n" && mine.replaceAll("alpha", "base") === today}`);
}
