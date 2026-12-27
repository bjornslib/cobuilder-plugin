import type { RemoteExecutionEnv } from "@earendil-works/pi-env";
import type { ProcessPort } from "../../core/host_ports.ts";
import { machinePort, type Wrap } from "../../hosts/durable/team_lead_machine/process_port.ts";

/**
 * A process port on the second machine of `env`. Each `run` starts one program in the working directory of `env`
 * (the `cwd` of the call names a folder of the host, so it is not used). `wrap` gives the argv that really runs,
 * so a probe can put `priority read` behind the shell of the machine that holds its settings.
 */
export function secondMachinePort(env: RemoteExecutionEnv, wrap?: Wrap): ProcessPort {
	return machinePort(env.connection, env.cwd, wrap);
}
