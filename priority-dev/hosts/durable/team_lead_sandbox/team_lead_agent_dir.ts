import { posix } from "node:path";

/** Return the persistent agent folder beside one team's session file. */
export function teamLeadAgentDir(sessionFile: string): string {
	const name = posix.basename(sessionFile, posix.extname(sessionFile));
	return posix.join(posix.dirname(sessionFile), `${name}.agent`);
}
