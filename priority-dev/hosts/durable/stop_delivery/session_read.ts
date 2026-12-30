// The one read of a session file (epic E2, "Safe read"). A team lead writes its session folder, so its session file may be a link to a file
// of the host, or a pipe, or it may change between a check and the read. So the program that reads it also refuses it: `dd` opens no link and
// waits for no writer of a pipe.
import { posix } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { ProcessPort } from "../../../core/host_ports.ts";

const READ_TIMEOUT_MS = 60_000;
/** The most bytes that the new text of one read expands to in the host. */
const MAX_EXPANDED = 128 * 1024 * 1024;
const expand = promisify(gunzip);
/** A pipe with no writer reads as empty with exit 0, so a read with no text is a failure. */
const NO_TEXT = "The session file gave no text";

// A short read gives a short block and `dd` reads on to the end, so no block size cuts a text.
const safeReadArgv = (file: string) => ["dd", `if=${file}`, "iflag=nofollow,nonblock", "bs=1M", "status=none"];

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
first $end | tail -c +$((from + 1)) | gzip -1 | base64`;

/** How much of one session file the host holds: the bytes of its complete lines, and their checksum. */
export type SessionMark = { end: number; sum: string };

/**
 * The complete lines of a session file that come after `known`, by the safe read. `fresh` says that the text is the whole file, because
 * the file does not start with what the host holds. Only the new lines leave the machine of the team lead, compressed.
 */
export async function readSessionFrom(ports: ProcessPort, file: string, known: SessionMark = { end: 0, sum: "" }): Promise<SessionMark & { fresh: boolean; text: string }> {
	const out = await succeed(ports, ["sh", "-c", FROM, "sh", String(known.end), known.sum, ...safeReadArgv(file)]);
	const at = out.indexOf("\n");
	const [end, from, ...sum] = out.slice(0, at).split(" ");
	const text = await expanded(out.slice(at + 1), Number(end) - Number(from));
	return { end: Number(end), sum: sum.join(" "), fresh: Number(from) === 0, text };
}

/** The text of a `gzip | base64` stream that holds `length` bytes. A shell pipe hides a failed program, so another length is a failed read. */
async function expanded(stream: string, length: number): Promise<string> {
	if (!(length <= MAX_EXPANDED)) throw new Error(`The safe read gave ${length} bytes, more than ${MAX_EXPANDED}`);
	// The expansion stops one byte after `length`, so a stream that holds far more costs no more memory.
	const bytes = await expand(Buffer.from(stream, "base64"), { maxOutputLength: length + 1 }).catch((error: unknown) => {
		throw new Error(`The safe read gave a broken stream: ${error instanceof Error ? error.message : String(error)}`);
	});
	if (bytes.length !== length) throw new Error(`The safe read gave a broken stream: ${bytes.length} bytes of ${length}`);
	return bytes.toString("utf8");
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
