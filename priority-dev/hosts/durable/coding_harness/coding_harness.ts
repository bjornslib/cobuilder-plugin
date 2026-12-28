import type { BoardArgs, BridgeResult } from "../team_lead_board/team_lead_board_contract.ts";

/** How one team lead starts. A lead with the board also gets `rolePrompt`, the text of its role. */
export type LeadStart = { sessionFile: string; agentDir: string; model: string; extraArgs: string[]; sandboxed: boolean } & (
	| { board: false; rolePrompt?: string }
	| { board: true; rolePrompt: string }
);

export type HarnessCommand = { args: string[]; files: { path: string; text: string }[] };

export type LeadSignal =
	| { kind: "run_started" }
	| { kind: "stopped" }
	| { kind: "steer_answered"; answer: "queued" | "refused" }
	| { kind: "board_call"; callId: string; args: BoardArgs | undefined };

export type SessionReader = {
	/** The id that the header of the session file names. */
	sessionId(text: string): string | undefined;
	newestLeafId(text: string): string | undefined;
	lastResponse(text: string): string;
	/** undefined: the text has no entry `afterLeafId`. */
	holdsSteer(text: string, afterLeafId: string, steer: string): boolean | undefined;
	workFolder(header: string): string | undefined;
};

export type CodingHarnessAdapter = {
	program: string;
	agentDirVariable: string;
	sessionFile(sessionDir: string, childId: string): string;
	leadCommand(start: LeadStart): HarnessCommand;
	/** The whole argv of one fresh inspector run of `program`, the program of this harness. */
	inspectorCommand(program: string, question: string, model: string): string[];
	/** One stdout line with no "\n". Never throws; undefined for noise. */
	signalOf(line: string): LeadSignal | undefined;
	/** The three line members return the line with its "\n". */
	taskLine(text: string): string;
	steerLine(text: string): string;
	boardAnswerLine(callId: string, result: BridgeResult): string;
	session: SessionReader;
};
