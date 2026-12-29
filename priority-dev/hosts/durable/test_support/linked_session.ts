// The files of one test of the safe read: the session file of a team lead, and a file of the host that the team lead must not reach.
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { onTestFinished } from "vitest";
import { makePipe } from "./real_machine.ts";

export const SECRET = "SECRET-OF-THE-HOST-9f3a";

/** A Pi session file whose last response is `text`. */
export function sessionWith(text: string): string {
	const header = { type: "session", version: 3, id: "sess-1", cwd: "/work/app" };
	const user = { type: "message", id: "m1", parentId: null, message: { role: "user", content: `${text} (steer id-1):` } };
	const reply = { type: "message", id: "m4", parentId: "m1", message: { role: "assistant", content: [{ type: "text", text }] } };
	return `${[header, user, reply].map((line) => JSON.stringify(line)).join("\n")}\n`;
}

/**
 * `file` is the session file of the lead and holds `text`. `secret` is a file of the host with the shape of a session file, so a read that
 * follows a link gives a response, a leaf, and a steer of it.
 */
export async function linkedSession(text = "Done with the reader.") {
	const dir = await mkdtemp(join(tmpdir(), "session-read-"));
	onTestFinished(() => rm(dir, { recursive: true, force: true }));
	const secret = join(dir, "host", "env");
	const file = join(dir, "jobs", "lead", "session", "lead.jsonl");
	for (const path of [secret, file]) await mkdir(dirname(path), { recursive: true });
	await writeFile(secret, sessionWith(SECRET));
	await writeFile(file, sessionWith(text));
	const replace = async (make: () => Promise<unknown> | void) => {
		await rm(file, { force: true });
		await make();
	};
	return {
		dir,
		file,
		secret,
		jobsRoot: join(dir, "jobs"),
		link: (target = secret) => replace(() => symlink(target, file)),
		pipe: () => replace(() => makePipe(file)),
		write: (content: string) => writeFile(file, content),
	};
}
