// Probe: the probe starts `pi --mode rpc` on the second machine through pi-env `openProcess`, and steers it on stdin. A Durable host does the same in route R2a.
// This file holds the pieces that the probe and a later Durable host need: `startRpcPi`, `sendSteer`, and the run log grammar (`describeRpcEvent`, `judgeRpcRunLog`).
// The live run is `pi_session_probe.ts`.
import { StringDecoder } from "node:string_decoder";
import { Writable } from "node:stream";
import { openProcess, type RemoteExecutionEnv } from "@earendil-works/pi-env";

/** How startRpcPi starts Pi. All fields are optional. */
export type RpcPiOptions = {
	/** The program and its leading arguments. The default is `["pi"]`. A wrapper such as `["sh", "-c", script, "sh"]` goes here. */
	command?: readonly string[];
	/** Arguments after `--mode rpc --session <file>`, for example `["--provider", "ollama", "--model", "glm-5.4"]`. */
	extraArgs?: readonly string[];
	/** Added to the environment of the Pi process on the second machine. */
	env?: Record<string, string>;
};

/** The running Pi session: its stdin, its stdout as events, and the process handles. */
export type RpcPi = { stdin: Writable; events: AsyncIterable<object>; pid: number; exited: Promise<number>; close(): void };

/** What a run of the Pi session probe shows, as `judgeRpcRunLog` reads it from the run log. */
export type RpcRunVerdict = {
	agentSettledSeen: boolean;
	steerDisposition: "queued" | "handled" | "rejected" | "not_observed";
	linkDropOutcome: "killed" | "survived" | "not_observed";
	/** The seconds after the link drop at which the check read the Pi process. It is null when the outcome is not_observed. */
	linkDropSeconds: number | null;
	/** True when Pi, restarted on the same session file, held the messages of the first run. */
	restartResumedSession: boolean;
};

/** The stdout of Pi as JSON objects. Records end at LF only. A line that is not a JSON object is noise and is skipped. */
function eventStream() {
	const items: object[] = [];
	const decoder = new StringDecoder("utf8");
	let rest = "";
	let ended = false;
	let wake: (() => void) | undefined;
	const notify = () => {
		wake?.();
		wake = undefined;
	};
	const take = (line: string) => {
		try {
			const value: unknown = JSON.parse(line.endsWith("\r") ? line.slice(0, -1) : line);
			if (typeof value === "object" && value !== null && !Array.isArray(value)) items.push(value);
		} catch {
			// not JSON: noise on stdout
		}
	};
	async function* events(): AsyncGenerator<object> {
		for (;;) {
			const next = items.shift();
			if (next !== undefined) yield next;
			else if (ended) return;
			else await new Promise<void>((resolve) => (wake = resolve));
		}
	}
	return {
		events: events(),
		onStdout(bytes: Uint8Array) {
			rest += decoder.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
			const lines = rest.split("\n");
			rest = lines.pop() ?? "";
			lines.forEach(take);
			notify();
		},
		end() {
			rest += decoder.end();
			if (rest !== "") take(rest);
			rest = "";
			ended = true;
			notify();
		},
	};
}

/** Start `pi --mode rpc --session <sessionFile>` on the second machine of `env`, through pi-env `openProcess`, with no shell of its own. */
export async function startRpcPi(env: RemoteExecutionEnv, sessionFile: string, options: RpcPiOptions = {}): Promise<RpcPi> {
	const stream = eventStream();
	const argv = [...(options.command ?? ["pi"]), "--mode", "rpc", "--session", sessionFile, ...(options.extraArgs ?? [])];
	const child = await openProcess(env.connection, { cwd: env.cwd, argv, env: options.env, onStdout: stream.onStdout });
	child.exited.then(stream.end, stream.end); // the stream ends on a clean exit, a loss of the link, and close()
	const stdin = new Writable({
		write(chunk: Buffer, _encoding, done) {
			child.write(chunk);
			done();
		},
		final(done) {
			child.closeStdin();
			done();
		},
	});
	return { stdin, events: stream.events, pid: child.pid, exited: child.exited, close: () => child.close() };
}

/** Send the steer command: one JSON line, `{"type":"steer","message":text}`, in one write. */
export function sendSteer(stdin: Writable, text: string): void {
	stdin.write(`${JSON.stringify({ type: "steer", message: text })}\n`);
}

type RpcEvent = { type?: string; command?: string; success?: boolean; error?: string; aborted?: boolean; data?: { disposition?: string; messages?: unknown[]; messageCount?: number }; message?: { role?: string; content?: unknown }; toolName?: string; args?: unknown; isError?: boolean };

/** The run log text of one Pi event. `judgeRpcRunLog` reads these lines, so the grammar has this one source. */
export function describeRpcEvent(event: object): string {
	const { type, command, success, error, aborted, data } = event as RpcEvent;
	if (type === "agent_settled") return `pi event: agent_settled aborted=${aborted}`;
	if (type === "response" && command === "steer") return success ? `pi steer response: disposition=${data?.disposition}` : `pi steer response: rejected: ${(error ?? "").replace(/\s*[\r\n]+\s*/g, " ")}`;
	if (type === "response") return `pi response: ${command} success=${success}`;
	return `pi event: ${type ?? "unknown"}`;
}

/** The run log line for the count of the exact steer text in the Pi session file, after the steer settled or after the restart. The run verdict does not read it. */
export function describeSteerCount(count: number, after: "steer" | "restart"): string {
	return `steer text in session file: count=${count} after=${after}`;
}

const SETTLED_LINE = /^\S+ pi event: agent_settled aborted=(?:true|false)$/;
const STEER_LINE = /^\S+ pi steer response: (?:disposition=(queued|handled)|(rejected): .*)$/;
const DROP_LINE = /^\S+ link drop: /;
const PI_LINE = /^\S+ pi process after link drop: (gone|still running) after (\d+(?:\.\d+)?) s$/;
const RESTART_LINE = /^\S+ pi restart on session file: path=.* resumed=(true|false)$/;

/** Read the lines of one Pi session run. A line that the grammar of `run.md` does not name is ignored. */
export function judgeRpcRunLog(lines: string[]): RpcRunVerdict {
	const runVerdict: RpcRunVerdict = { agentSettledSeen: false, steerDisposition: "not_observed", linkDropOutcome: "not_observed", linkDropSeconds: null, restartResumedSession: false };
	let dropped = false;
	for (const line of lines) {
		if (SETTLED_LINE.test(line)) runVerdict.agentSettledSeen = true;
		const steer = STEER_LINE.exec(line);
		if (steer !== null && runVerdict.steerDisposition === "not_observed") runVerdict.steerDisposition = (steer[1] ?? steer[2]) as RpcRunVerdict["steerDisposition"];
		if (DROP_LINE.test(line)) dropped = true;
		const pi = PI_LINE.exec(line);
		if (dropped && pi !== null && runVerdict.linkDropOutcome === "not_observed") {
			runVerdict.linkDropOutcome = pi[1] === "gone" ? "killed" : "survived";
			runVerdict.linkDropSeconds = Number(pi[2]);
		}
		if (RESTART_LINE.exec(line)?.[1] === "true") runVerdict.restartResumedSession = true;
	}
	return runVerdict;
}
