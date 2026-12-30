// Put the test and script files of the base over the copy of a job's committed work. Arguments: base folder, copy folder.
// The first line of output is the JSON list of the files that the work had changed or deleted (openrig-borrowings E8).
import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";

const [base, copy] = process.argv.slice(1);

const TEST_FOLDER = /(^|\/)(test|tests|__tests__|test_support|spec|scripts)\//;
const TEST_NAME = /(^|\/)([^/]*\.(test|spec)\.[^/]*|[^/]*_test\.[^/]*|test_[^/]*|conftest\.py|package\.json|Makefile|justfile|pytest\.ini|tox\.ini|(vitest|jest|playwright)\.config\.[^/]*)$/;
/** A shell script at the root runs the checks. A shell file deeper down can be product code. */
const ROOT_SCRIPT = /^[^/]*\.sh$/;

function* testFiles(folder = "") {
	for (const entry of readdirSync(join(base, folder), { withFileTypes: true })) {
		const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
		if (entry.isDirectory()) {
			if (entry.name !== ".git") yield* testFiles(path);
		} else if (TEST_FOLDER.test(path) || TEST_NAME.test(path) || ROOT_SCRIPT.test(path)) yield path;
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
for (const path of testFiles()) {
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
console.log(JSON.stringify(changed.sort()));
