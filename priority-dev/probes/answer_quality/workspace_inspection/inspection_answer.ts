// The answer of the tuned orchestrator that may inspect the workspace of the team lead once for each row.
// Call 1 is the tuned prompt and the offer, or in "always" mode the order to inspect first. An INSPECT reply runs one inspector session in the replay of the workspace at the stop.
// Call 2 is the tuned prompt and the quoted inspection. Its reply is the answer, even when it asks to inspect again.
import { rmSync } from "node:fs";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { quoteInspection } from "../../../hosts/durable/workspace_inspection/inspection_quote.ts";
import { inspectWorkspaceAt, type InspectionResult } from "../../../hosts/durable/workspace_inspection/workspace_inspection.ts";
import type { AnswerFunction } from "../answer_quality_score.ts";
import { tunedOrchestratorPrompt, type OrchestratorTuning } from "../orchestrator_tuning/tuned_orchestrator_prompt.ts";
import { archiveInto, workspaceCommit } from "./workspace_replay.ts";

const OFFER = "If you need to check the workspace of the team lead before you reply, reply with one line only: INSPECT: <your question>";
const ALWAYS = "Check the workspace of the team lead before you reply. Reply now with one line only: INSPECT: <what to check>";
const NO_WORKSPACE = "The workspace of the team lead is not available for this stop. Reply from the stop alone.";
const REPLY_NOW = "Write your reply to the team lead now. You cannot inspect the workspace again.";
const INSPECT = /^\s*inspect:\s*(.*)$/is;

export type InspectionMode = "offer" | "always";
export type InspectionOptions = { ports: ProcessPort; inspectorModel: string; tmpRoot: string; mode?: InspectionMode };

/** The answer function of `scoreOrchestrator` for the inspection run. `extra` saves the workspace state and the inspection of the row. */
export function inspectionAnswer(tuning: OrchestratorTuning, options: InspectionOptions): AnswerFunction {
	const prompt = tunedOrchestratorPrompt(tuning);
	const lookups = new Map<string, string | null>();
	return async (row, model, client) => {
		const base = prompt(row);
		const at = workspaceCommit(row.sessionFile, row.leafId, lookups);
		if (!at.ok) return { answer: await client.complete(model, [base, "", NO_WORKSPACE].join("\n")), extra: { workspace: at.reason, inspection: null } };
		const first = await client.complete(model, [base, "", options.mode === "always" ? ALWAYS : OFFER].join("\n"));
		const question = INSPECT.exec(first)?.[1]?.trim() ?? null;
		if (question === null) return { answer: first, extra: { workspace: "replayed", inspection: null } };
		const replay = archiveInto(at, options.tmpRoot);
		const result: InspectionResult = replay.ok ? await inspectThenDelete(options, replay.dir, question) : { ok: false, reason: replay.reason };
		const answer = await client.complete(model, [base, "", quoteInspection(row.id, question, result), "", REPLY_NOW].join("\n"));
		const inspection = result.ok ? { question, ok: true } : { question, ok: false, reason: result.reason };
		return { answer, extra: { workspace: replay.ok ? "replayed" : replay.reason, inspection } };
	};
}

/** Runs one inspection in the replay folder, and deletes the folder once the inspection returns. */
async function inspectThenDelete(options: InspectionOptions, dir: string, question: string): Promise<InspectionResult> {
	try {
		return await inspectWorkspaceAt(options.ports, dir, question, { model: options.inspectorModel });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
