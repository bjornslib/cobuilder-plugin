import { posix } from "node:path";
import { randomUUID } from "node:crypto";
import { StringDecoder } from "node:string_decoder";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { openProcess, type RemoteExecutionEnv } from "@earendil-works/pi-env";
import { type LaunchOptions, teamLeadArgv } from "../secret_sharing/team_lead_launch.ts";
import { secretNames } from "../secret_sharing/secret_vault.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

type RpcProcess = Awaited<ReturnType<typeof openProcess>>;
type StopHandler = Parameters<TeamLeadRoute["onStop"]>[0];
type SteerAnswer = "queued" | "refused";

/** One team lead. `token` names its live Pi process, so that a replaced process can no longer speak for it. */
type Lead = { sessionFile: string; workDir: string; secrets: string[]; process: RpcProcess | undefined; token: object; steers: ((answer: SteerAnswer) => void)[]; stops: Promise<void> };

const jsonLine = (value: object) => `${JSON.stringify(value)}\n`;

/**
 * Route R2a. Each team lead is one `pi --mode rpc --session <file>` process on the second machine, started through pi-env `openProcess`.
 * A stop is the `agent_settled` event on stdout. A steer is one `prompt` line with `streamingBehavior: "steer"` on stdin: Pi starts a run with it at a stop,
 * and queues it as a steer during a run. A plain `steer` line only queues, and an idle Pi never delivers it. The steer is answered when Pi answers.
 * A restart starts a new process on the same session file and sends no task.
 * With `launch`, each team lead starts through `teamLeadArgv`, with the secrets that `start` names, or else those that its task names as `secret:NAME`, and keeps them at a restart.
 */
export function createRpcTeamLeadRoute(options: {
	env: RemoteExecutionEnv;
	sessionDir: string;
	leafId(sessionFile: string): Promise<string>;
	jobsRoot?: string;
	/** Start each team lead with only its named secrets and the model key. Omitted: `pi --mode rpc --session <file>`. */
	launch?: LaunchOptions;
	/** Gets the error of a stop that the handler or `leafId` failed, and the id of the team lead. That stop is lost; the next one still runs. */
	onError?(error: unknown, childId: string): void;
}): TeamLeadRoute {
	if (options.launch?.sandbox !== undefined && options.jobsRoot === undefined) throw new Error("A sandbox needs jobsRoot so each team lead has its own folders");
	const leads = new Map<string, Lead>();
	let handler: StopHandler | undefined;

	function refuseSteers(lead: Lead): void {
		for (const answer of lead.steers.splice(0)) answer("refused");
	}

	// The stops of one team lead run one after the other, so the handler sees them in order, each with the newest leaf.
	// A failed stop goes to `onError` and does not stop the next one. A failing `onError` cannot stop it either.
	function queueStop(childId: string, lead: Lead): void {
		lead.stops = lead.stops
			.then(async () => handler?.({ childId, leafId: await options.leafId(lead.sessionFile) }))
			.catch((error: unknown) => {
				try {
					options.onError?.(error, childId);
				} catch {
					// the hook of the host failed: the stops of this team lead still go on
				}
			});
	}

	function onEvent(childId: string, lead: Lead, event: { type?: string; command?: string; success?: boolean; data?: { disposition?: string } }): void {
		if (event.type === "agent_settled") queueStop(childId, lead);
		else if (event.type === "response" && event.command === "prompt") lead.steers.shift()?.(event.success === true && (event.data?.disposition === "started" || event.data?.disposition === "queued") ? "queued" : "refused");
	}

	/** Start Pi on the session file of `lead`. Events come only from the newest process of the lead. */
	async function launch(childId: string, lead: Lead): Promise<RpcProcess> {
		const token = {};
		lead.token = token;
		const decoder = new StringDecoder("utf8");
		let rest = "";
		const onStdout = (bytes: Uint8Array) => {
			if (lead.token !== token) return;
			rest += decoder.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
			const lines = rest.split("\n");
			rest = lines.pop() ?? "";
			for (const line of lines) {
				try {
					const event: unknown = JSON.parse(line.endsWith("\r") ? line.slice(0, -1) : line);
					if (typeof event === "object" && event !== null && !Array.isArray(event)) onEvent(childId, lead, event);
				} catch {
					// not JSON: noise on stdout
				}
			}
		};
		const process = await openProcess(options.env.connection, {
			cwd: lead.workDir,
			argv: options.launch === undefined
				? ["pi", "--mode", "rpc", "--session", lead.sessionFile]
				: teamLeadArgv({ ...options.launch, names: lead.secrets, sessionFile: lead.sessionFile, workDir: lead.workDir }),
			onStdout,
		});
		const ended = () => {
			if (lead.token !== token) return;
			lead.process = undefined;
			refuseSteers(lead);
		};
		process.exited.then(ended, ended);
		lead.process = process;
		return process;
	}

	return {
		async start(task, startOptions) {
			const childId = `team-lead-${randomUUID()}`;
			const jobDir = options.jobsRoot === undefined ? undefined : posix.join(options.jobsRoot, childId);
			const workDir = jobDir === undefined ? options.env.cwd : posix.join(jobDir, "work");
			const sessionDir = jobDir === undefined ? options.sessionDir : posix.join(jobDir, "session");
			if (jobDir !== undefined) {
				await options.env.createDir(workDir, { recursive: true }, BACKGROUND_CONTEXT);
				await options.env.createDir(sessionDir, { recursive: true }, BACKGROUND_CONTEXT);
			}
			const lead: Lead = { sessionFile: `${sessionDir}/${childId}.jsonl`, workDir, secrets: startOptions?.secrets ?? secretNames(task), process: undefined, token: {}, steers: [], stops: Promise.resolve() };
			const process = await launch(childId, lead);
			leads.set(childId, lead);
			process.write(jsonLine({ type: "prompt", message: task }));
			return { childId, sessionFile: lead.sessionFile };
		},
		onStop(next) {
			handler = next;
		},
		async steer(childId, text) {
			const lead = leads.get(childId);
			if (lead?.process === undefined) return "refused";
			const answer = new Promise<SteerAnswer>((resolve) => lead.steers.push(resolve));
			lead.process.write(jsonLine({ type: "prompt", message: text, streamingBehavior: "steer" }));
			return answer;
		},
		async restart(childId) {
			const lead = leads.get(childId);
			if (lead === undefined) throw new Error(`Unknown team lead ${childId}`);
			lead.token = {};
			refuseSteers(lead);
			lead.process?.closeStdin();
			lead.process?.close();
			lead.process = undefined;
			await launch(childId, lead);
		},
	};
}
