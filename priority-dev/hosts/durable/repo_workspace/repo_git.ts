import { posix } from "node:path";
import { gitArgv, type LaunchOptions } from "../secret_sharing/team_lead_launch.ts";

/** The vault secret that a repo job reads: a fine-grained token, seen by git and gh as GH_TOKEN and GITHUB_TOKEN. */
export const TOKEN_NAME = "GITHUB_PERSONAL_ACCESS_TOKEN";

/**
 * The argv of one git command of the host, run inside a bubblewrap sandbox. The job's work folder (`<jobDir>/work`, where `<jobDir>` holds the
 * session file), or `workDir` when given, is bound read-write. No session folder and no other folder of the host is bound, apart from the mirror:
 * - `mirror` use: the owner folder of `mirror` is read-write, and the token is the one secret, which git reads through its credential helper.
 * - `job` use: `mirror` is read-only, and no secret is named.
 * Throws without a sandbox setting, or when `mirror` does not sit in `reposRoot/.host/<owner>/<name>.git`.
 */
export function repoGitArgv(o: { launch: LaunchOptions; sessionFile: string; reposRoot: string; mirror: string; args: string[]; use: "mirror" | "job"; workDir?: string }): string[] {
	if (o.launch.sandbox === undefined) throw new Error("git runs only inside a sandbox: the launch needs a sandbox setting");
	const hostRoot = posix.join(o.reposRoot, ".host");
	const owner = posix.dirname(o.mirror);
	if (posix.dirname(owner) !== hostRoot) throw new Error(`The mirror ${o.mirror} is not in ${hostRoot}`);
	const workDir = o.workDir ?? posix.join(posix.dirname(posix.dirname(o.sessionFile)), "work");
	const access = o.use === "mirror" ? { names: [TOKEN_NAME], readOnly: [], writable: [owner] } : { names: [], readOnly: [o.mirror], writable: [] };
	return gitArgv({ vaultDir: o.launch.vaultDir, ...access, workDir, args: o.args });
}
