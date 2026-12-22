import { exportOf } from "./board_seat_modules.ts";
import type { BoardFamilyHost } from "../board_family_contract.ts";
import type { LaunchOptions } from "../../../hosts/durable/secret_sharing/team_lead_launch.ts";

/** The part of the Pi tool context and tool that `priority-board.ts` uses. */
export type ToolContext = { ui: { editor(title: string, prefill?: string): Promise<string | undefined> } };
export type ToolResult = { content: { type: string; text?: string }[]; isError?: boolean };
export type BoardTool = {
	name: string;
	parameters: { type?: string; properties?: Record<string, unknown> };
	execute(id: string, params: Record<string, unknown>, signal: AbortSignal | undefined, update: undefined, ctx: ToolContext): Promise<ToolResult>;
};
export type SessionContext = { mode: "tui" | "rpc" | "json" | "print" };
export type ToolCall = { toolName: string; input: Record<string, unknown> };
export type ToolCallBlock = { block?: boolean; reason?: string };
export type PriorityBoardPi = {
	registerTool(tool: BoardTool): void;
	on(event: "session_start", handler: (event: unknown, ctx: SessionContext) => void): void;
	on(event: "tool_call", handler: (event: ToolCall, ctx: SessionContext) => ToolCallBlock | undefined): void;
};
export type PriorityBoardExtension = (pi: PriorityBoardPi) => void;

/** `pi_dialog_answer.ts`: answer one parsed stdout event of a lead's Pi process. */
export type AnswerBoardDialog = (
	event: unknown,
	host: BoardFamilyHost,
	leadId: string,
	write: (line: string) => void | Promise<void>,
) => Promise<string | undefined>;

/** `board_runs/sandboxed_lead_run.ts`: put the extension in the lead's agent folder and give the argv to start. */
export type PrepareSandboxedLead = (o: LaunchOptions & { names: string[]; sessionFile: string; workDir: string }) => Promise<string[]>;

export const EXTENSION_FILE = new URL("../../../team_lead_extension/priority-board.ts", import.meta.url);

export const loadExtension = () => exportOf<PriorityBoardExtension>("../../../team_lead_extension/priority-board.ts", "default");
export const loadAnswerBoardDialog = () => exportOf<AnswerBoardDialog>("../pi_dialog_answer.ts", "answerBoardDialog");
export const loadPrepareSandboxedLead = () => exportOf<PrepareSandboxedLead>("../board_runs/sandboxed_lead_run.ts", "prepareSandboxedLead");
