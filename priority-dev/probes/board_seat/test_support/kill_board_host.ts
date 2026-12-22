import { spawn } from "node:child_process";
import { join } from "node:path";
import type { KillPoint } from "./seat_call_modules.ts";

const SCRIPT = join(import.meta.dirname, "killable_board_process.ts");

/** Run the killable host to its end, and return how it ended. */
export async function runToKill(storeFile: string, scenario: KillPoint): Promise<{ signal: NodeJS.Signals | null; code: number | null; output: string }> {
	const child = spawn(process.execPath, [SCRIPT, storeFile, scenario], { stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 });
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	return new Promise((resolve) => child.once("close", (code, signal) => resolve({ code, signal, output })));
}
