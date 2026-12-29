// The processes of team leads: the clean end of each process at a host stop, and the kill of each marked process that is left.
import type { ProcessPort } from "../../../core/host_ports.ts";
import { TEAM_LEAD_MARK } from "../secret_sharing/team_lead_launch.ts";
import type { LeadProcess } from "../team_lead_machine/team_lead_machine.ts";

const CLOSE_MS = 10_000;
const SEARCH_MS = 60_000;

// Kills each process whose environment holds one of the arguments as a whole entry. A process can start another one during a
// pass, so it looks again while a pass killed one. A machine that is not Linux has no /proc, so it has nothing to search.
const KILL_MARKED = `[ -d /proc ] || { [ "$(uname)" != Linux ] && exit 0; echo "this machine has no /proc" >&2; exit 1; }
entries=()
for entry; do entries+=(-e "$entry"); done
for pass in 1 2 3 4 5; do
  found=
  for file in $(grep -lszxF "\${entries[@]}" /proc/[0-9]*/environ); do
    pid=\${file%/environ}
    kill -KILL "\${pid##*/}" 2>/dev/null && found=1
  done
  [ -n "$found" ] || break
  sleep 0.1
done`;

/** Kill each process on the machine of `ports` that holds the mark of one of `childIds`. Throws when the search itself fails. */
export async function killMarked(ports: ProcessPort, childIds: string[]): Promise<void> {
	const entries = childIds.map((childId) => `${TEAM_LEAD_MARK}=${childId}`);
	const { exitCode, stderr } = await ports.run(["bash", "-c", KILL_MARKED, "kill-marked", ...entries], { cwd: ".", timeoutMs: SEARCH_MS });
	if (exitCode !== 0) throw new Error(`The search for the processes of ${childIds.join(", ")} failed with exit ${exitCode}: ${stderr.trim()}`);
}

/** Close each input, and kill each process that has not ended after 10 seconds. It returns when all have ended. */
export async function endProcesses(processes: LeadProcess[]): Promise<void> {
	const running = new Set(processes);
	const ended = processes.map((process) => {
		const done = () => void running.delete(process);
		return process.exited.then(done, done);
	});
	for (const process of processes) process.closeStdin();
	const timer = setTimeout(() => {
		for (const process of running) process.close();
	}, CLOSE_MS);
	await Promise.all(ended);
	clearTimeout(timer);
}
