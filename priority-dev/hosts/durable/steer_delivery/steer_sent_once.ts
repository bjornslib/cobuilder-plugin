import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import type { TranscriptRef } from "../stop_delivery/team_lead_route.ts";

const CAT_TIMEOUT_MS = 60_000;

/**
 * True when the session file of a team lead holds the steer: a `message` entry with role `user`, after the entry of the stop (`afterLeafId`),
 * whose text holds `text`. Pi stores a steer once, as the user message that it takes from the queue (slice 5 counted it: 1 after the steer
 * and after a restart). The same text before the stop was the steer of an older stop, and an assistant message or a tool result is no steer.
 * Throws when the file cannot be read, or when it has no entry for the stop, so the caller never sends on a guess that the steer is missing.
 */
export async function steerWasSent(
	ports: ProcessPort,
	ref: TranscriptRef,
	afterLeafId: string,
	text: string,
	session: SessionReader,
): Promise<boolean> {
	if (ref.sessionFile === undefined) throw new Error("The transcript ref names no session file");
	const run = await ports.run(["cat", ref.sessionFile], { cwd: ".", timeoutMs: CAT_TIMEOUT_MS });
	if (run.exitCode !== 0) throw new Error(`cat exited with ${run.exitCode}: ${(run.stderr || run.stdout).trim().split("\n").pop() ?? ""}`);
	const sent = session.holdsSteer(run.stdout, afterLeafId, text);
	if (sent === undefined) throw new Error(`The session file ${ref.sessionFile} holds no entry ${afterLeafId}`);
	return sent;
}
