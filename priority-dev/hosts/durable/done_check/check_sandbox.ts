// The argv of one command of a done check, in a bubblewrap run on the machine of the team leads (openrig-borrowings E8).
import { readFileSync } from "node:fs";

const SCRIPT = readFileSync(new URL("./check_sandbox.sh", import.meta.url), "utf8");

/** `env -i` and a sandbox that binds `readOnly` and `readWrite` only, starts in `cwd`, loads nvm from `nvmDir`, and runs `inner`. */
export function checkArgv(o: { nvmDir: string; readOnly: string[]; readWrite: string[]; cwd: string; inner: string[] }): string[] {
	const folders = [String(o.readOnly.length), ...o.readOnly, String(o.readWrite.length), ...o.readWrite];
	return ["/usr/bin/env", "-i", "bash", "--norc", "--noprofile", "-c", SCRIPT, "check-sandbox", o.cwd, ...folders, o.nvmDir, ...o.inner];
}
