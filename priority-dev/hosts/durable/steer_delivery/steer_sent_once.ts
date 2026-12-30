import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import { readSessionFile } from "../stop_delivery/session_read.ts";
import type { TranscriptRef } from "../stop_delivery/team_lead_route.ts";

/** The end of the line of the host. It closes the id, so the mark of one id never matches a longer id. */
/** What the line of the host above a steer holds, and no other message does. */
export const steerMarkOf = (steerId: string) => `(steer ${steerId}):`;

/** The line that only the host writes above a steer, with the lead thread when the host posted into one. */
export const roleLine = (steerId: string, threadId?: string) => `From your orchestrator, in your lead thread${threadId === undefined ? "" : ` ${threadId}`} ${steerMarkOf(steerId)}\n`;

/**
 * True when a user message of the session file of a team lead holds the id of the steer. Pi stores a steer once, as the user message that
 * it takes from the queue. A lead can read the id in its lead thread, so an assistant message or a tool result does not count.
 * Throws when the file cannot be read, so the caller never sends on a guess that the steer is missing.
 */
export async function steerWasSent(ports: ProcessPort, ref: TranscriptRef, steerId: string, session: SessionReader): Promise<boolean> {
	if (ref.sessionFile === undefined) throw new Error("The transcript ref names no session file");
	return session.holdsSteer(await readSessionFile(ports, ref.sessionFile), steerMarkOf(steerId));
}
