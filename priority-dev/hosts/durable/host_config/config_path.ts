import { existsSync, lstatSync, readlinkSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** The path that a read of `path` reaches, also when the file does not exist yet or a link points to no file. */
function realPath(path: string): string {
	try {
		return realpathSync.native(path);
	} catch {
		if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) return realPath(resolve(dirname(path), readlinkSync(path)));
		const parent = dirname(path);
		return parent === path ? path : join(realPath(parent), basename(path));
	}
}

function holds(folder: string, file: string): boolean {
	const rest = relative(realPath(folder), file);
	return rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest);
}

/**
 * The config file of the host: `flag` of `--config`, else `priority.yaml` in the folder of the store. It returns the real path.
 * It throws for a `flag` that names no file, and for a file inside the jobs folder or the repos folder, which a team lead can write.
 */
export function configFileOf(o: { flag?: string; storeFile: string; jobsRoot?: string; reposRoot?: string }): string {
	const named = o.flag ?? join(dirname(o.storeFile), "priority.yaml");
	if (o.flag !== undefined && !existsSync(o.flag)) throw new Error(`--config names no file: ${o.flag}`);
	const file = realPath(named);
	const inside = [o.jobsRoot, o.reposRoot].find((folder) => folder !== undefined && holds(folder, file));
	if (inside !== undefined) throw new Error(`The config file ${named} is inside ${inside}, which a team lead can write`);
	return file;
}
