import { posix } from "node:path";

/** Return the agent folder beside one team's session file. A sandboxed launch makes it again at each start. */
export function teamLeadAgentDir(sessionFile: string): string {
	const name = posix.basename(sessionFile, posix.extname(sessionFile));
	return posix.join(posix.dirname(sessionFile), `${name}.agent`);
}
