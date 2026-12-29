// A process port that runs real programs, for the tests of the safe read. A session read is only safe when the real program refuses.
import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { ProcessPort } from "../../../core/host_ports.ts";

const takesNofollow = (program: string) => spawnSync(program, ["if=/dev/null", "iflag=nofollow,nonblock", "status=none"]).status === 0;

/** A `PATH` entry whose `dd` is a GNU dd, or "" when the `dd` of the machine already is one. Undefined: this machine has none. */
function gnuDdFolder(): string | undefined {
	if (takesNofollow("dd")) return "";
	// macOS: its own dd knows no `nofollow`. GNU coreutils installs `gdd`.
	const gdd = spawnSync("sh", ["-c", "command -v gdd"], { encoding: "utf8" }).stdout.trim();
	if (gdd === "" || !takesNofollow(gdd)) return undefined;
	const bin = mkdtempSync(join(tmpdir(), "gnu-dd-"));
	symlinkSync(gdd, join(bin, "dd"));
	return bin;
}

const ddFolder = gnuDdFolder();
/** False on a machine with no GNU dd, which no team lead machine is: a team lead needs `bwrap`, so it runs on Linux. */
export const HAS_GNU_DD = ddFolder !== undefined;

/** Far longer than any read of a test, also on a busy Mac that starts a new script slowly: a program that waits on a pipe is killed and counted. */
const HANG_MS = 25_000;

/** `timedOut` lists each program that was killed because it did not end. `bin` folders come first in `PATH`. */
export function realPort(o: { bin?: string[]; before?(argv: string[]): void } = {}) {
	const calls: string[][] = [];
	const timedOut: string[][] = [];
	const path = [...(o.bin ?? []), ...(ddFolder ? [ddFolder] : []), process.env.PATH].join(delimiter);
	const port: ProcessPort = {
		run(argv, options) {
			o.before?.(argv);
			calls.push([...argv]);
			const { promise, resolve } = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>();
			const env = { ...process.env, PATH: path, ...options.env };
			const child = execFile(argv[0]!, argv.slice(1), { cwd: options.cwd, env, timeout: HANG_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
				if (error?.killed) timedOut.push([...argv]);
				resolve({ exitCode: error === null ? 0 : typeof error.code === "number" ? error.code : 1, stdout, stderr });
			});
			child.stdin?.end();
			return promise;
		},
	};
	return { port, calls, timedOut, path };
}

export const writeProgram = (file: string, script: string) => writeFileSync(file, `#!/bin/sh\n${script}\n`, { mode: 0o755 });

export function makePipe(file: string): void {
	if (spawnSync("mkfifo", [file]).status !== 0) throw new Error(`mkfifo ${file} failed`);
}
