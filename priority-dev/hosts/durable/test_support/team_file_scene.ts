// A fake machine for the cards of team files: a vault, a model list, and the session reads of the fake process port.
import type { ProcessPort } from "../../../core/host_ports.ts";
import { createRedactor } from "../secret_sharing/secret_redaction.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "./oversight_modules.ts";
import { fakeProcessPort } from "./process_port.ts";
import { VAULT_DIR } from "./secret_sharing_modules.ts";
import { sessionTextAt, TEAM_LEAD_FILE } from "./steer_gate_modules.ts";

export const SECRET_VALUE = "value-of-api-token-5e21";

/** A port and a route of a host that can start the job of a team file. `models` are the lines of the model list. */
export function teamFileMachine(models: string[]) {
	const base = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, structuredClone(STEERABLE_READ_OUTPUT)).port;
	const port: ProcessPort = {
		async run(argv, options) {
			if (argv.includes("--list-models")) return { exitCode: 0, stdout: `${models.join("\n")}\n`, stderr: "" };
			if (argv[0] === "ls" && argv[1] === VAULT_DIR) return { exitCode: 0, stdout: "API_TOKEN\n", stderr: "" };
			if (argv[0] === "cat" && argv.at(-1)?.startsWith(`${VAULT_DIR}/`)) return { exitCode: 0, stdout: `${SECRET_VALUE}\n`, stderr: "" };
			return base.run(argv, options);
		},
	};
	const fake = fakeRoute();
	fake.route.repos = true;
	return { port, fake, secrets: { vaultDir: VAULT_DIR, redactor: createRedactor({ env: {} }) } };
}
