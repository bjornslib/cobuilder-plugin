// The host side of the board call of a team lead: one signal in, one stdin line out (contracts.md, "The RPC request of a team lead").
// The route takes the team lead from the pipe, so the request holds no identity.
import type { BoardArgs, BridgeResult, TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";

export type BoardDialogPipe = {
	board: TeamLeadBoard | undefined;
	childId: string;
	/** The line that answers a board call, from the coding harness. */
	answerLine(callId: string, result: BridgeResult): string;
	/** Write one line to the process that asked. False: that process was replaced or has ended, so nothing was written. */
	write(line: string): Promise<boolean>;
	/** Gets the error of a board call that failed. */
	onError(error: unknown): void;
};

const refusal = (reason: string): BridgeResult => ({ v: 1, ok: false, reason });

async function resultOf(pipe: BoardDialogPipe, callId: string, args: BoardArgs | undefined): Promise<BridgeResult> {
	if (args === undefined) return refusal("not a board request");
	if (pipe.board === undefined) return refusal("this host has no board");
	try {
		return await pipe.board.callBoard(pipe.childId, callId, args);
	} catch (error) {
		// The team lead waits for an answer with no timeout, so it must get one.
		pipe.onError(error);
		return refusal("the board call failed");
	}
}

/**
 * Answer one board call of a team lead. The pending outcomes of the result count as reported only after the answer is written.
 */
export async function answerBoardCall(call: { callId: string; args: BoardArgs | undefined }, pipe: BoardDialogPipe): Promise<void> {
	const result = await resultOf(pipe, call.callId, call.args);
	if (!(await pipe.write(pipe.answerLine(call.callId, result)))) return;
	const reported = result.pending_outcomes?.map((notice) => notice.request_id) ?? [];
	if (reported.length > 0) await pipe.board?.markLeadReported(pipe.childId, reported);
}
