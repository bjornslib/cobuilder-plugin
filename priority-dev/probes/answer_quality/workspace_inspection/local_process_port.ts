// The process port of the score run: one command on this machine, with no stdin. A run past its timeout is killed, and the port throws.
import { spawn } from "node:child_process";
import type { ProcessPort } from "../../../core/host_ports.ts";

type RunResult = { exitCode: number; stdout: string; stderr: string };

export function processPort(): ProcessPort {
	return {
		run(argv, options) {
			const { promise, resolve, reject } = Promise.withResolvers<RunResult>();
			const [command, ...args] = argv;
			if (command === undefined) return Promise.reject(new Error("no command"));
			const child = spawn(command, args, { cwd: options.cwd, env: { ...process.env, ...options.env }, stdio: ["ignore", "pipe", "pipe"], timeout: options.timeoutMs });
			let [stdout, stderr] = ["", ""];
			child.stdout.on("data", (chunk) => (stdout += chunk));
			child.stderr.on("data", (chunk) => (stderr += chunk));
			child.on("error", reject);
			child.on("close", (code, signal) => {
				if (code === null) reject(new Error(`${command} stopped by ${signal ?? "a signal"} after at most ${options.timeoutMs} ms`));
				else resolve({ exitCode: code, stdout, stderr });
			});
			return promise;
		},
	};
}
