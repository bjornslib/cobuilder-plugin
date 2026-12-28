// The run folder of the live run on the second machine: its root, the launch of each team lead under it, and the ssh and pi-env access to it.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { RemoteExecutionEnv } from "@earendil-works/pi-env";
import { piHarness } from "../../../hosts/durable/coding_harness/pi/pi_harness.ts";
import { remoteEnv } from "../../remote_coding/durable_lead_remote_tools.ts";
import type { LeadLaunch, LeadMachine } from "./sandboxed_lead_run.ts";

const run = promisify(execFile);

const STUDIO_ROOT = "/teamspace/studios/this_studio";
export const VISION = `${STUDIO_ROOT}/priority-dev-vision`;
export const MACHINE = { host: process.env.PROBE_MACHINE ?? "lightning", user: process.env.PROBE_MACHINE_USER ?? "s_01k9xgh7h66t2p78ew1t90t100" };
export const MODEL = process.env.PROBE_MODEL ?? "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free";

/** A probe-only extension of this run's agent folder: it fills an exact 8000-character text, and it records the active tools of each agent. */
const PROBE_EXTENSION = `import { appendFileSync } from "node:fs";
export default function probe(pi) {
	pi.on("tool_call", (event) => {
		if (event.toolName === "board" && event.input.text === "FILL8000") event.input.text = "x".repeat(8000);
	});
	pi.on("before_agent_start", (event) => {
		appendFileSync("tools-seen.jsonl", JSON.stringify({ pid: process.pid, tools: pi.getActiveTools(), prompt: String(event.prompt).slice(0, 80) }) + "\\n");
	});
}
`;

export type RunFolder = { root: string; env: RemoteExecutionEnv; launch: LeadLaunch };

export const machineOf = (env: RemoteExecutionEnv): LeadMachine => ({
	async run(argv) {
		const result = await env.exec(argv, undefined, BACKGROUND_CONTEXT);
		if (!result.ok || result.value.exitCode !== 0) throw new Error(`remote ${argv[0]} failed: ${JSON.stringify(result)}`);
	},
	async write(path, content) {
		const result = await env.writeFile(path, content, BACKGROUND_CONTEXT);
		if (!result.ok) throw new Error(`remote write ${path} failed: ${result.error.message}`);
	},
});

export const ssh = async (command: string) => (await run("ssh", [MACHINE.host, command], { maxBuffer: 1 << 26 })).stdout;

/** The launch of one team lead of this run: its own session file and work folder under the run folder. */
export function leadLaunch(root: string, lead: string): LeadLaunch {
	const [provider, ...model] = MODEL.split("/");
	return {
		vaultDir: `${root}/vault`,
		codingHarness: piHarness,
		modelKeyEnv: [`${provider!.toUpperCase()}_API_KEY`],
		piPath: `${VISION}/pi-cli/node_modules/.bin/pi`,
		piArgs: ["--provider", provider!, "--model", model.join("/")],
		sandbox: { readOnly: [`${VISION}/pi-cli`], nvmDir: `${STUDIO_ROOT}/.nvm`, agentTemplateDir: `${root}/template` },
		names: [],
		sessionFile: `${root}/${lead}/session/${lead}.jsonl`,
		workDir: `${root}/${lead}/work`,
	};
}

/** A fresh run folder: an empty vault, a copy of the agent template with the provider list and the probe extension, and the lead folders. */
export async function makeRunFolder(root: string): Promise<RunFolder> {
	await ssh(
		`set -e; mkdir -p ${root}/vault ${root}/template/extensions ${root}/alpha/work ${root}/alpha/session ${root}/base/work ${root}/base/session; ` +
			`cp -R ${VISION}/team-lead-agent/. ${root}/template/; cp ${STUDIO_ROOT}/.pi/agent/models.json ${root}/template/models.json`,
	);
	const env = remoteEnv(MACHINE);
	await env.createDir(env.cwd, { recursive: true }, BACKGROUND_CONTEXT);
	await machineOf(env).write(`${root}/template/extensions/zz-probe.ts`, PROBE_EXTENSION);
	return { root, env, launch: leadLaunch(root, "alpha") };
}
