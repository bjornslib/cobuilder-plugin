// Make the test, script, and runner config files of a copy of a job's committed work those of the base. Arguments: base folder, copy folder.
// A file of the base goes over the copy, and a file that the work added goes. The first line of output is the JSON list of the files that
// the work had changed, deleted, or added (openrig-borrowings E8).
import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";

const [base, copy] = process.argv.slice(1);

const TEST_FOLDER = /(^|\/)(test|tests|__tests__|test_support|spec|scripts)\//;
const TEST_NAME = /(^|\/)([^/]*\.(test|spec)\.[^/]*|[^/]*[_-]test\.[^/]*|tests?\.[^/]*|test[_-][^/]*|conftest\.py)$/;
/**
 * A file that tells a runner or a package manager what to run, or how. A committed `node_modules` counts too: it puts its own programs first
 * on the PATH of a package script.
 */
const RUNNER_CONFIG =
	/(^|\/)(node_modules(\/.*)?|package\.json|pnpm-workspace\.yaml|\.npmrc|\.yarnrc[^/]*|\.pnpmfile\.[^/]*|bunfig\.toml|tsconfig[^/]*\.json|(vite|vitest|jest|playwright|babel)\.config\.[^/]*|vitest\.workspace\.[^/]*|\.babelrc[^/]*|\.mocharc[^/]*|\.?pytest\.(ini|toml)|pyproject\.toml|setup\.cfg|tox\.ini|noxfile\.py|(GNU)?[Mm]akefile|\.?[Jj]ustfile)$/;
/** A shell script at the root runs the checks. A shell file deeper down can be product code. */
const ROOT_SCRIPT = /^[^/]*\.sh$/;

function* testFiles(root, folder = "") {
	for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
		const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
		// A link with the name of a test folder stands for that folder.
		const inTestFolder = () => TEST_FOLDER.test(entry.isSymbolicLink() ? `${path}/` : path);
		if (entry.isDirectory()) {
			if (entry.name !== ".git") yield* testFiles(root, path);
		} else if (inTestFolder() || TEST_NAME.test(path) || RUNNER_CONFIG.test(path) || ROOT_SCRIPT.test(path)) yield path;
	}
}

/** Make each folder above `path` in the copy a real folder, so that no link of the work leads a base file elsewhere. */
function realFolders(path) {
	let folder = copy;
	for (const part of path.split("/").slice(0, -1)) {
		folder = join(folder, part);
		const stat = lstatSync(folder, { throwIfNoEntry: false });
		if (stat?.isDirectory()) continue;
		if (stat !== undefined) rmSync(folder);
		mkdirSync(folder);
	}
}

function same(from, fromStat, to) {
	const toStat = lstatSync(to, { throwIfNoEntry: false });
	if (toStat === undefined) return false;
	if (fromStat.isSymbolicLink()) return toStat.isSymbolicLink() && readlinkSync(from) === readlinkSync(to);
	return toStat.isFile() && (fromStat.mode & 0o111) === (toStat.mode & 0o111) && readFileSync(from).equals(readFileSync(to));
}

const changed = [];
const ofBase = new Set(testFiles(base));
for (const path of ofBase) {
	realFolders(path);
	const from = join(base, path);
	const to = join(copy, path);
	const fromStat = lstatSync(from);
	if (same(from, fromStat, to)) continue;
	changed.push(path);
	rmSync(to, { recursive: true, force: true });
	if (fromStat.isSymbolicLink()) symlinkSync(readlinkSync(from), to);
	else copyFileSync(from, to);
}
for (const path of testFiles(copy)) {
	if (ofBase.has(path)) continue;
	changed.push(path);
	rmSync(join(copy, path));
}
console.log(JSON.stringify(changed.sort()));
