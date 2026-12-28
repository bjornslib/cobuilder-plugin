import { type Connection, openProcess, RemoteExecutionEnv } from "@earendil-works/pi-env";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { machinePort, type Wrap } from "./process_port.ts";

export { localConnection, sshConnectionTo } from "./connections.ts";

export type LeadProcess = { write(text: string): void; closeStdin(): void; close(): void; exited: Promise<number> };

export type TeamLeadMachine = {
	ports: ProcessPort;
	open(o: { cwd: string; argv: readonly string[]; onStdout(bytes: Uint8Array): void }): Promise<LeadProcess>;
	makeFolder(path: string): Promise<void>;
	folder: string;
};

/** The team lead machine on `connection`, with its work in `folder`. `wrap` changes the argv that `ports.run` starts. */
export function machineOver(connection: Connection, folder: string, wrap?: Wrap): TeamLeadMachine {
	const files = new RemoteExecutionEnv({ connection, id: `team-lead-machine:${folder}`, cwd: folder });
	return {
		ports: machinePort(connection, folder, wrap),
		folder,
		open: (o) => openProcess(connection, { cwd: o.cwd, argv: o.argv, onStdout: o.onStdout }),
		async makeFolder(path) {
			const result = await files.createDir(path, { recursive: true }, BACKGROUND_CONTEXT);
			if (!result.ok) throw result.error;
		},
	};
}
