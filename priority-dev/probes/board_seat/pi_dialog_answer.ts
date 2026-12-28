// The host side of the board dialog of a Pi team lead: one stdout event in, one stdin line out. The lead is the owner of the pipe.
import type { BoardArgs, BoardFamilyHost, BridgeResult } from "./board_family_contract.ts";

type Dialog = { type?: unknown; method?: unknown; id?: unknown; title?: unknown; prefill?: unknown };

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

/**
 * Answer one parsed stdout event of the Pi process of `leadId`. An event that is no `editor` dialog gives undefined and writes nothing.
 * The pending outcomes of the result count as reported only after `write` has ended.
 */
export async function answerBoardDialog(
	event: unknown,
	host: BoardFamilyHost,
	leadId: string,
	write: (line: string) => void | Promise<void>,
): Promise<string | undefined> {
	const dialog = event as Dialog | null;
	if (dialog?.type !== "extension_ui_request" || dialog.method !== "editor" || typeof dialog.id !== "string") return undefined;
	const args = dialog.title === "priority-board" ? argsOf(dialog.prefill) : undefined;
	const result: BridgeResult =
		args === undefined ? { v: 1, ok: false, reason: "not a priority-board request" } : await host.callBoard(leadId, dialog.id, args);
	const line = `${JSON.stringify({ type: "extension_ui_response", id: dialog.id, value: JSON.stringify(result) })}\n`;
	await write(line);
	const reported = result.pending_outcomes?.map((notice) => notice.request_id) ?? [];
	if (reported.length > 0) await host.markLeadReported(leadId, reported);
	return line;
}
