import type { Writable } from "node:stream";
import type { RemoteExecutionEnv } from "@earendil-works/pi-env";
import { exportOf } from "./remote_modules.ts";

/** How startRpcPi starts Pi. All fields are optional. */
export type RpcPiOptions = {
	/** The program and its leading arguments. The default is `["pi"]`. A wrapper such as `["sh", "-c", script, "sh"]` goes here. */
	command?: readonly string[];
	/** Arguments after `--mode rpc --session <file>`, for example `["--provider", "ollama", "--model", "glm-5.4"]`. */
	extraArgs?: readonly string[];
	/** Added to the environment of the Pi process on the second machine. The Ollama key goes here. */
	env?: Record<string, string>;
};

/** The running Pi session. `stdin`, `events`, and the process handles. */
export type RpcPi = {
	stdin: Writable;
	events: AsyncIterable<object>;
	pid: number;
	exited: Promise<number>;
	/** Kill the Pi process on the second machine. */
	close(): void;
};

export type StartRpcPi = (env: RemoteExecutionEnv, sessionFile: string, options?: RpcPiOptions) => Promise<RpcPi>;
export type SendSteer = (stdin: Writable, text: string) => void;
export type DescribeRpcEvent = (event: object) => string;

/** What a run of the Pi session probe shows, as `judgeRpcRunLog` reads it from the run log. */
export type RpcRunVerdict = {
	agentSettledSeen: boolean;
	steerDisposition: "queued" | "handled" | "rejected" | "not_observed";
	/** What the link drop did to the Pi process on the second machine. */
	linkDropOutcome: "killed" | "survived" | "not_observed";
	/** The seconds after the link drop at which the check read the Pi process. It is null when the outcome is not_observed. */
	linkDropSeconds: number | null;
	/** True when Pi, restarted on the same session file, held the messages of the first run. */
	restartResumedSession: boolean;
};
export type JudgeRpcRunLog = (lines: string[]) => RpcRunVerdict;

const MODULE = "../pi_session_over_pi_env.ts";
export const loadStartRpcPi = () => exportOf<StartRpcPi>(MODULE, "startRpcPi");
export const loadSendSteer = () => exportOf<SendSteer>(MODULE, "sendSteer");
export const loadDescribeRpcEvent = () => exportOf<DescribeRpcEvent>(MODULE, "describeRpcEvent");
export const loadJudgeRpcRunLog = () => exportOf<JudgeRpcRunLog>(MODULE, "judgeRpcRunLog");
