// The calls to the studio that a scenario run makes over ssh: the model keys and the vault values, the job folders, and the removal of a run.
// An argv is quoted for the remote shell, and no secret value goes into an argv. ssh itself failing (exit 255) throws, so an outage is not read as a missing file.

import { execFile } from "node:child_process";
import { posix } from "node:path";

export const STUDIO = "lightning";
export const REMOTE_HOME = "/teamspace/studios/this_studio/priority-dev-vision";
const SSH_TIMEOUT_MS = 120_000;
const SSH_FAILED = 255;

export type StudioRun = { code: number; stdout: string; stderr: string };

const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

/** One command on the studio. A non-zero exit gives the code; a failed ssh, or a run that never ends, throws. */
export function onStudio(argv: string[]): Promise<StudioRun> {
	const { promise, resolve, reject } = Promise.withResolvers<StudioRun>();
	const args = ["-o", "BatchMode=yes", STUDIO, argv.map(quote).join(" ")];
	execFile("ssh", args, { timeout: SSH_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
		if (error === null) return resolve({ code: 0, stdout, stderr });
		if (typeof error.code !== "number" || error.code === SSH_FAILED) return reject(new Error(`ssh to ${STUDIO} failed: ${stderr.slice(0, 300) || error.message}`));
		resolve({ code: error.code, stdout, stderr });
	});
	return promise;
}

/** The vault folder on the studio: PRIORITY_VAULT_DIR when it is set. The studio .env is in its parent folder. */
export const vaultDir = () => process.env.PRIORITY_VAULT_DIR || `${REMOTE_HOME}/secrets`;

/** The last value of `NAME=` in the studio .env. The value is read into memory only: it is never printed or put in an argv. */
export async function studioEnvValue(name: string): Promise<string> {
	const run = await onStudio(["cat", `${posix.dirname(vaultDir())}/.env`]);
	const line = run.stdout.split("\n").reverse().find((text) => text.startsWith(`${name}=`));
	if (run.code !== 0 || line === undefined) throw new Error(`${name} is missing from the .env of ${STUDIO}`);
	return line.slice(name.length + 1).replace(/\r$/, "");
}

/** The value of the vault file `NAME`, without its final line break. A missing file gives "". */
export async function vaultValueOf(name: string): Promise<string> {
	const run = await onStudio(["cat", `${vaultDir()}/${name}`]);
	return run.code === 0 ? run.stdout.replace(/\n$/, "") : "";
}

/** The names of the entries of a folder on the studio. A folder that is not there lists nothing. */
export async function listStudioFolder(path: string): Promise<string[]> {
	const run = await onStudio(["ls", "-1", path]);
	return run.code === 0 ? run.stdout.split("\n").filter((name) => name !== "") : [];
}

/** The text of a file on the studio, or undefined when it is not there. */
export async function readStudioFile(path: string): Promise<string | undefined> {
	const run = await onStudio(["cat", path]);
	return run.code === 0 ? run.stdout : undefined;
}

export async function removeStudioPath(path: string): Promise<void> {
	const run = await onStudio(["rm", "-rf", "--", path]);
	if (run.code !== 0) throw new Error(`could not remove ${path} on ${STUDIO}: ${run.stderr.slice(0, 300)}`);
}
