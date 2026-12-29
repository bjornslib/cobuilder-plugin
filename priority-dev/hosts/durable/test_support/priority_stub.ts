// A `priority` program for a real process port. It keeps its argv and the text of the session file that it got.
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeProgram } from "./real_machine.ts";

export function priorityStub(readOutput: object) {
	const dir = mkdtempSync(join(tmpdir(), "priority-stub-"));
	const textOf = (name: string) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "");
	writeProgram(
		join(dir, "priority"),
		`cat "$2" >> '${dir}/seen'
printf '%s\\n' "$*" >> '${dir}/argv'
if [ "$1" = read ]; then cat <<'JSON'
${JSON.stringify(readOutput)}
JSON
fi`,
	);
	return {
		bin: dir,
		/** The argv of each call of one kind, without the program name. */
		calls: (kind: "read" | "advance") => textOf("argv").split("\n").map((line) => line.split(" ")).filter((argv) => argv[0] === kind),
		/** Every character that a call read from its session file. */
		seen: () => textOf("seen"),
	};
}
