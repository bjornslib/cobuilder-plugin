// The log of the live run: the raw lines of Pi and the notes of the run.
import { appendFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LOG = fileURLToPath(new URL("../sandboxed-lead-run.log", import.meta.url));

const stamp = () => new Date().toISOString();
export const note = (text: string) => {
	const line = `${stamp()} # ${text}`;
	appendFileSync(LOG, `${line}\n`);
	console.log(line.slice(0, 600));
};

/** A raw line of the pipe: `<` is stdout of Pi, `>` is stdin of Pi. */
export const logLine = (direction: "<" | ">", line: string) => appendFileSync(LOG, `${stamp()} ${direction} ${line}\n`);

export const startLog = () => writeFileSync(LOG, "# `<` stdout of Pi, `>` stdin of Pi, `#` notes of the run. message_update lines are left out.\n");
