import type { ProcessPort } from "../../../core/host_ports.ts";
import type { TranscriptRef } from "../stop_delivery/team_lead_route.ts";

const CAT_TIMEOUT_MS = 60_000;

/**
 * The raw lines of a session file, read on the machine of the team lead with `cat`. Lines count from 1, and `from` and `to` are inclusive.
 * The range cuts first, the search (a plain, case-sensitive match on the raw line) cuts next, and `maxBytes` keeps the earliest lines that fit.
 * A line counts its bytes plus one for its line break.
 */
export async function sessionTranscript(
	ports: ProcessPort,
	ref: TranscriptRef,
	options: { from?: number; to?: number; search?: string; maxBytes?: number } = {},
): Promise<{ lines: string[]; truncated: boolean }> {
	if (ref.sessionFile === undefined) throw new Error("The transcript ref names no session file");
	const run = await ports.run(["cat", ref.sessionFile], { cwd: ".", timeoutMs: CAT_TIMEOUT_MS });
	if (run.exitCode !== 0) throw new Error(`cat exited with ${run.exitCode}: ${(run.stderr || run.stdout).trim().split("\n").pop() ?? ""}`);
	const all = run.stdout.split("\n");
	if (all.at(-1) === "") all.pop();
	const { from = 1, to = all.length, search, maxBytes } = options;
	const ranged = all.slice(Math.max(from, 1) - 1, to);
	const found = search === undefined ? ranged : ranged.filter((line) => line.includes(search));
	if (maxBytes === undefined) return { lines: found, truncated: false };
	let used = 0;
	const kept: string[] = [];
	for (const line of found) {
		used += Buffer.byteLength(line) + 1;
		if (used > maxBytes) return { lines: kept, truncated: true };
		kept.push(line);
	}
	return { lines: kept, truncated: false };
}
