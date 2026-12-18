import { posix } from "node:path";
import { gitArgv, type LaunchOptions } from "../secret_sharing/team_lead_launch.ts";

/** The vault secret that a repo job reads: a fine-grained token, seen by git and gh as GH_TOKEN and GITHUB_TOKEN. */
export const TOKEN_NAME = "GITHUB_PERSONAL_ACCESS_TOKEN";

/**
 * The argv of one git command of the host, run inside a bubblewrap sandbox. The sandbox binds the owner folder of `mirror` read-write, and
 * the job's work folder (`<jobDir>/work`, where `<jobDir>` holds the session file). It gives no other folder of the host, and no session folder.
 * The token is the only secret of the environment, and git reads it through its credential helper. Throws without a sandbox setting, or when
 * `mirror` does not sit in `reposRoot/<owner>/<name>.git`.
 */
export function repoGitArgv(o: { launch: LaunchOptions; sessionFile: string; reposRoot: string; mirror: string; args: string[] }): string[] {
	if (o.launch.sandbox === undefined) throw new Error("git runs only inside a sandbox: the launch needs a sandbox setting");
	const root = posix.normalize(o.reposRoot).replace(/\/$/, "");
	const owner = posix.dirname(o.mirror);
	if (posix.dirname(owner) !== root) throw new Error(`The mirror ${o.mirror} is not in the repos root ${o.reposRoot}`);
	const workDir = posix.join(posix.dirname(posix.dirname(o.sessionFile)), "work");
	return gitArgv({ vaultDir: o.launch.vaultDir, names: [TOKEN_NAME], writable: [owner], workDir, args: o.args });
}
