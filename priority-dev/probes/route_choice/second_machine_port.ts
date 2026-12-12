import { StringDecoder } from "node:string_decoder";
import { openProcess, type RemoteExecutionEnv } from "@earendil-works/pi-env";
import type { ProcessPort } from "../../core/host_ports.ts";

const TIMED_OUT = 124;

/**
 * A process port on the second machine of `env`. Each `run` starts one program through pi-env `openProcess` in the working directory of `env`
 * (the `cwd` of the call names a folder of the host, so it is not used), and ends it at `timeoutMs`. `wrap` gives the argv that really runs,
 * so a probe can put `priority read` behind the shell of the machine that holds its settings.
 */
export function secondMachinePort(env: RemoteExecutionEnv, wrap: (argv: readonly string[]) => readonly string[] = (argv) => argv): ProcessPort {
	return {
		async run(argv, options) {
			const decoders = { out: new StringDecoder("utf8"), err: new StringDecoder("utf8") };
			let stdout = "";
			let stderr = "";
			const child = await openProcess(env.connection, {
				cwd: env.cwd,
				argv: wrap(argv),
				env: options.env,
				onStdout: (bytes) => (stdout += decoders.out.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))),
				onStderr: (bytes) => (stderr += decoders.err.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))),
			});
			child.closeStdin();
			let timedOut = false;
			const timer = setTimeout(() => {
				timedOut = true;
				child.close();
			}, options.timeoutMs);
			try {
				const exitCode = await child.exited.catch(() => (timedOut ? TIMED_OUT : 1));
				return { exitCode, stdout: stdout + decoders.out.end(), stderr: timedOut ? `${stderr}timed out after ${options.timeoutMs} ms` : stderr + decoders.err.end() };
			} finally {
				clearTimeout(timer);
			}
		},
	};
}
