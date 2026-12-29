// The write of the config file of the host: in one step, at the place that a symlink points to, and with the mode of the file.
import { chmodSync, lstatSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** The path that `file` stands for: the end of its links, also when nothing is there yet. */
function targetOf(file: string): string {
	try {
		return realpathSync(file);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		if (!lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) return file;
		return targetOf(resolve(dirname(file), readlinkSync(file)));
	}
}

/** A temporary file beside the target takes its place, so a reader never gets half a file. A link to the file stays. */
export function replaceFile(file: string, text: string): void {
	const target = targetOf(file);
	const temporary = `${target}.${process.pid}.tmp`;
	const found = statSync(target, { throwIfNoEntry: false });
	const mode = found === undefined ? undefined : found.mode & 0o7777;
	try {
		// Closed until it has the mode of the old file, so no other user reads it in between.
		writeFileSync(temporary, text, mode === undefined ? {} : { mode: 0o600 });
		if (mode !== undefined) chmodSync(temporary, mode);
		renameSync(temporary, target);
	} finally {
		rmSync(temporary, { force: true });
	}
}
