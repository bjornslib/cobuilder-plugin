import type { BoardArgs, BridgeResult } from "../team_lead_board/team_lead_board_contract.ts";

/** How one team lead starts. A lead with the board also gets `rolePrompt`, the text of its role. A sandboxed lead starts its sub agents on `subAgentModel`, when there is one. */
export type LeadStart = { sessionFile: string; agentDir: string; model: string; extraArgs: string[]; sandboxed: boolean; subAgentModel?: string } & (
	| { board: false; rolePrompt?: string }
	| { board: true; rolePrompt: string }
);

export type HarnessCommand = { args: string[]; files: { path: string; text: string }[] };

export type LeadSignal =
	| { kind: "run_started" }
	| { kind: "stopped" }
	| { kind: "steer_answered"; answer: "queued" | "refused" }
	| { kind: "board_call"; callId: string; args: BoardArgs | undefined }
	| { kind: "stats"; percent: number | null; window: number | null; cost: number | null };

/** One entry of the own session of a team lead. `n` counts from 1 in the text that was read. */
export type SessionEntry = { n: number; kind: "input" | "assistant" | "tool-call" | "tool-result"; tool?: string; text: string; time: number };

/** How a session stands against the leaf of the last saved stop. `messageId` names the newest message, when it is not "same". */
export type ResumeState = { state: "same" | "settled" | "cut off"; messageId?: string };

/** Why the model provider ended a turn. "no credit" and "key refused" do not pass by themselves. */
export type ProviderFailureKind = "rate limit" | "unavailable" | "no credit" | "key refused" | "other";

/** A turn that ended with an error of the model provider and not with an answer. `message` is the text of the provider. */
export type ProviderFailure = { kind: ProviderFailureKind; message: string };

export type SessionReader = {
	/** The id that the header of the session file names. */
	sessionId(text: string): string | undefined;
	newestLeafId(text: string): string | undefined;
	lastResponse(text: string): string;
	/** The failure that ended the newest turn, or undefined when that turn did not end with one. */
	providerFailure(text: string): ProviderFailure | undefined;
	/** True when a user message holds `mark`. */
	holdsSteer(text: string, mark: string): boolean;
	/** `lines` counts the complete lines of `text`, the ones that end with LF. `entries` are those of the complete lines after the first `fromLine`. */
	entries(text: string, fromLine: number): { entries: SessionEntry[]; lines: number };
	/** "same": no message after `savedLeafId`. "settled": the newest one is a finished answer. "cut off": a run did not end. */
	resumeStateOf(text: string, savedLeafId: string | undefined): ResumeState;
};

export type CodingHarnessAdapter = {
	program: string;
	agentDirVariable: string;
	sessionFile(sessionDir: string, childId: string): string;
	/** The model of a lead: what the extra arguments name, and the rest from `hostModel`. `""` when neither names a whole model. */
	modelOf(hostModel: string, extraArgs: string[]): string;
	/** The arguments of `program` that print its model list. */
	modelListArgs(): string[];
	/** True when `output`, of either list, holds exactly `model`. */
	modelListed(output: string, model: string): boolean;
	/** The command of a second list, for a model that the first one may lack. Undefined when there is none. */
	providerListCommand(model: string): string[] | undefined;
	/** A `start.model` replaces the model flags of `start.extraArgs`. */
	leadCommand(start: LeadStart): HarnessCommand;
	/** The whole argv of one fresh inspector run of `program`, the program of this harness. */
	inspectorCommand(program: string, question: string, model: string): string[];
	/** One stdout line with no "\n". Never throws; undefined for noise. */
	signalOf(line: string): LeadSignal | undefined;
	/** The three line members return the line with its "\n". */
	taskLine(text: string): string;
	steerLine(text: string): string;
	/** The one line that asks the harness for its figures. Its answer is a `stats` signal. */
	statsLine(): string;
	boardAnswerLine(callId: string, result: BridgeResult): string;
	session: SessionReader;
};
