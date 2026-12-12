import type { ProcessPort } from "../../../core/host_ports.ts";
import type { TranscriptRef } from "../stop_delivery/team_lead_route.ts";

const CAT_TIMEOUT_MS = 60_000;

type Entry = { id?: string; type?: string; message?: { role?: string; content?: unknown } };

/** The text of a user message: a string as it is, or the text blocks of its content joined by a newline. */
function messageText(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return (content as { type?: string; text?: unknown }[])
		.filter((block) => block.type === "text" && typeof block.text === "string")
		.map((block) => block.text as string)
		.join("\n");
}

function entriesOf(text: string): Entry[] {
	const entries: Entry[] = [];
	for (const line of text.split("\n")) {
		try {
			const value: unknown = JSON.parse(line);
			if (typeof value === "object" && value !== null && !Array.isArray(value)) entries.push(value as Entry);
		} catch {
			// an empty or broken line holds no entry
		}
	}
	return entries;
}

/**
 * True when the session file of a team lead holds the steer: a `message` entry with role `user`, after the entry of the stop (`afterLeafId`),
 * whose text holds `text`. Pi stores a steer once, as the user message that it takes from the queue (slice 5 counted it: 1 after the steer
 * and after a restart). The same text before the stop was the steer of an older stop, and an assistant message or a tool result is no steer.
 * Throws when the file cannot be read, or when it has no entry for the stop, so the caller never sends on a guess that the steer is missing.
 */
export async function steerWasSent(ports: ProcessPort, ref: TranscriptRef, afterLeafId: string, text: string): Promise<boolean> {
	if (ref.sessionFile === undefined) throw new Error("The transcript ref names no session file");
	const run = await ports.run(["cat", ref.sessionFile], { cwd: ".", timeoutMs: CAT_TIMEOUT_MS });
	if (run.exitCode !== 0) throw new Error(`cat exited with ${run.exitCode}: ${(run.stderr || run.stdout).trim().split("\n").pop() ?? ""}`);
	const entries = entriesOf(run.stdout);
	const stop = entries.findIndex((entry) => entry.type !== "session" && entry.id === afterLeafId);
	if (stop < 0) throw new Error(`The session file ${ref.sessionFile} holds no entry ${afterLeafId}`);
	return entries.slice(stop + 1).some((entry) => entry.type === "message" && entry.message?.role === "user" && messageText(entry.message.content).includes(text));
}
