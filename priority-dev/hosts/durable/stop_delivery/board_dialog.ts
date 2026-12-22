// The host side of the board dialog of a team lead: one stdout event in, one stdin line out (contracts.md, "The RPC request of a team lead").
// The route takes the team lead from the pipe, so the request holds no identity.
import type { BoardArgs, BridgeResult, TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";

type Dialog = { type?: unknown; method?: unknown; id?: unknown; title?: unknown; prefill?: unknown };

export type BoardDialogPipe = {
	board: TeamLeadBoard | undefined;
	childId: string;
	/** Write one line to the process that asked. False: that process was replaced or has ended, so nothing was written. */
	write(line: string): Promise<boolean>;
	/** Gets the error of a board call that failed. */
	onError(error: unknown): void;
};

/** The board arguments of a `BridgeRequest`, or undefined when the text is not one. */
function argsOf(prefill: unknown): BoardArgs | undefined {
	if (typeof prefill !== "string") return undefined;
	let request: { v?: unknown; args?: unknown } | null;
	try {
		request = JSON.parse(prefill) as typeof request;
	} catch {
		return undefined;
	}
	const args = request?.v === 1 ? request.args : undefined;
	return typeof args === "object" && args !== null && !Array.isArray(args) ? (args as BoardArgs) : undefined;
}

const refusal = (reason: string): BridgeResult => ({ v: 1, ok: false, reason });

async function resultOf(pipe: BoardDialogPipe, dialogId: string, dialog: Dialog): Promise<BridgeResult> {
	const args = dialog.title === "priority-board" ? argsOf(dialog.prefill) : undefined;
	if (args === undefined) return refusal("not a priority-board request");
	if (pipe.board === undefined) return refusal("this host has no board");
	try {
		return await pipe.board.callBoard(pipe.childId, dialogId, args);
	} catch (error) {
		// The dialog has no timeout, so the team lead must get an answer.
		pipe.onError(error);
		return refusal("the board call failed");
	}
}

/**
 * Answer one parsed stdout event of a team lead. An event that is no `editor` dialog writes nothing.
 * The pending outcomes of the result count as reported only after the response is written.
 */
export async function answerBoardDialog(event: unknown, pipe: BoardDialogPipe): Promise<void> {
	const dialog = event as Dialog;
	if (dialog.type !== "extension_ui_request" || dialog.method !== "editor" || typeof dialog.id !== "string") return;
	const result = await resultOf(pipe, dialog.id, dialog);
	if (!(await pipe.write(`${JSON.stringify({ type: "extension_ui_response", id: dialog.id, value: JSON.stringify(result) })}\n`))) return;
	const reported = result.pending_outcomes?.map((notice) => notice.request_id) ?? [];
	if (reported.length > 0) await pipe.board?.markLeadReported(pipe.childId, reported);
}
