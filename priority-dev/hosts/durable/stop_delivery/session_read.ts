// The one read of a session file (epic E2, "Safe read"). A team lead writes its session folder, so its session file may be a link to a file
// of the host, or a pipe, or it may change between a check and the read. So the program that reads it also refuses it: `dd` opens no link and
// waits for no writer of a pipe.
import { posix } from "node:path";
import type { ProcessPort } from "../../../core/host_ports.ts";

const READ_TIMEOUT_MS = 60_000;
/** A pipe with no writer reads as empty with exit 0, so a read with no text is a failure. */
const NO_TEXT = "The session file gave no text";

const safeReadArgv = (file: string) => ["dd", `if=${file}`, "iflag=nofollow,nonblock", "status=none"];

// `$1` is the copy, `$2` its folder, and the rest is the safe read. The rename leaves an earlier copy whole for a run that still reads it.
const COPY = `set -e
copy=$1 new=$1.$$
mkdir -p "$2"
trap 'rm -f "$new"' EXIT
shift 2
"$@" of="$new"
[ -s "$new" ] || { echo '${NO_TEXT}' >&2; exit 1; }
mv -f "$new" "$copy"`;

async function succeed(ports: ProcessPort, argv: string[]): Promise<string> {
	const run = await ports.run(argv, { cwd: ".", timeoutMs: READ_TIMEOUT_MS });
	// Only stderr goes into the error: stdout is text of the file.
	if (run.exitCode !== 0) throw new Error(`The safe read exited with ${run.exitCode}: ${run.stderr.trim().split("\n").pop() ?? ""}`);
	return run.stdout;
}

/** The text of a regular session file. A link, a pipe, an empty file, or a missing file rejects. */
export async function readSessionFile(ports: ProcessPort, file: string): Promise<string> {
	const text = await succeed(ports, safeReadArgv(file));
	if (text === "") throw new Error(`${NO_TEXT}: ${file}`);
	return text;
}

// `$1` and `$2` are the length and the checksum of the text that the host holds, and the rest is the safe read. One copy gives every
// figure, so the file cannot change between them. The first line is the end of the last complete line, where the new text starts, and the
// checksum up to that end. A text that no longer starts as the host holds it starts at 0 again.
const FROM = `set -e
known=$1 sum=$2
shift 2
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
copy=$dir/session
"$@" of="$copy"
[ -s "$copy" ] || { echo '${NO_TEXT}' >&2; exit 1; }
first() { [ "$1" -eq 0 ] || head -c "$1" "$copy"; }
end=$(($(wc -c < "$copy")))
[ "$(tail -c 1 "$copy" | wc -l)" -eq 1 ] || end=$((end - $(tail -n 1 "$copy" | wc -c)))
from=0
if [ "$known" -le "$end" ] && [ "$(first "$known" | cksum)" = "$sum" ]; then from=$known; fi
echo $end $from $(first $end | cksum)
first $end | tail -c +$((from + 1))`;

/** How much of one session file the host holds: the bytes of its complete lines, and their checksum. */
export type SessionMark = { end: number; sum: string };

/**
 * The complete lines of a session file that come after `known`, by the safe read. `fresh` says that the text is the whole file, because
 * the file does not start with what the host holds. Only the new lines leave the machine of the team lead.
 */
export async function readSessionFrom(ports: ProcessPort, file: string, known: SessionMark = { end: 0, sum: "" }): Promise<SessionMark & { fresh: boolean; text: string }> {
	const out = await succeed(ports, ["sh", "-c", FROM, "sh", String(known.end), known.sum, ...safeReadArgv(file)]);
	const at = out.indexOf("\n");
	const [end, from, ...sum] = out.slice(0, at).split(" ");
	return { end: Number(end), sum: sum.join(" "), fresh: Number(from) === 0, text: out.slice(at + 1) };
}

/**
 * A copy of the session file under `hostDir`, for a program that takes a path. No sandbox binds `hostDir`, so no team lead can change the
 * copy. The copy of one session file has one path, so old copies do not pile up.
 */
export async function copyForReader(ports: ProcessPort, file: string, hostDir: string): Promise<string> {
	const copy = posix.join(hostDir, posix.basename(file));
	await succeed(ports, ["sh", "-c", COPY, "sh", copy, hostDir, ...safeReadArgv(file)]);
	return copy;
}
