import { StringDecoder } from "node:string_decoder";
import { type Connection, openProcess } from "@earendil-works/pi-env";
import type { ProcessPort } from "../../../core/host_ports.ts";

const TIMED_OUT = 124;

export type Wrap = (argv: readonly string[]) => readonly string[];

/**
 * A process port on the machine of `connection`. Each `run` starts one program through pi-env `openProcess` in `folder`
 * (the `cwd` of the call is not used) and ends it at `timeoutMs`, when the call names one. `wrap` gives the argv that really runs.
 */
export function machinePort(connection: Connection, folder: string, wrap: Wrap = (argv) => argv): ProcessPort {
	return {
		async run(argv, options) {
			const decoders = { out: new StringDecoder("utf8"), err: new StringDecoder("utf8") };
			let stdout = "";
			let stderr = "";
			const child = await openProcess(connection, {
				cwd: folder,
				argv: wrap(argv),
				env: options.env,
				onStdout: (bytes) => (stdout += decoders.out.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))),
				onStderr: (bytes) => (stderr += decoders.err.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))),
			});
			child.closeStdin();
			let timedOut = false;
			const end = () => {
				timedOut = true;
				child.close();
			};
			const timer = options.timeoutMs === undefined ? undefined : setTimeout(end, options.timeoutMs);
			try {
				const exitCode = await child.exited.catch(() => (timedOut ? TIMED_OUT : 1));
				return { exitCode, stdout: stdout + decoders.out.end(), stderr: timedOut ? `${stderr}timed out after ${options.timeoutMs} ms` : stderr + decoders.err.end() };
			} finally {
				clearTimeout(timer);
			}
		},
	};
}
