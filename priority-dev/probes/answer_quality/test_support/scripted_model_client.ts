import type { LeadQuestion } from "./lead_question_modules.ts";

/** The model client contract that scoreOrchestrator takes as its fourth argument: one prompt in, the reply text out. */
export type ModelClient = { complete(model: string, prompt: string): Promise<string> };

export const ORCHESTRATOR_MODEL = "ollama/deepseek-v4-pro:0813";
export const JUDGE_MODEL = "ollama/kimi-k3.1-pro";

export type ClientCall = {
	kind: "answer" | "judge";
	model: string;
	prompt: string;
	/** The id of the row that the prompt is about. */
	id: string;
	/** 1 for the first judge call of a row, 2 for the retry. Always 1 for an answer call. */
	attempt: number;
};

export type Script = {
	/** The orchestrator reply for a row. Default: "approved". A throw makes the client reject. */
	answer?: (row: LeadQuestion, prompt: string) => string;
	/** The raw judge reply for a row, its answer, and the attempt number. Default: a good JSON reply with score 0.5. */
	judge?: (row: LeadQuestion, answer: string, attempt: number) => string;
};

export const judgeReply = (score: unknown, note = "Same decision, nothing missing."): string => JSON.stringify({ score, note });

const ROW_TOKEN = /PRIVATE-(?:QUESTION|RESPONSE)-(q-\d+):/;

/** A scripted model client. The row of a call comes from the private tokens that `leadQuestion` puts in the question and the response. */
export function scriptedClient(rows: LeadQuestion[], script: Script = {}, judgeModel: string = JUDGE_MODEL): { client: ModelClient; calls: ClientCall[] } {
	const calls: ClientCall[] = [];
	const judgeAttempts = new Map<string, number>();
	const client: ModelClient = {
		async complete(model, prompt) {
			const id = ROW_TOKEN.exec(prompt)?.[1] ?? "";
			const row = rows.find((candidate) => candidate.id === id);
			if (row === undefined) throw new Error(`scripted client: no row in the prompt for model ${model}`);
			if (model !== judgeModel) {
				calls.push({ kind: "answer", model, prompt, id, attempt: 1 });
				return (script.answer ?? (() => "approved"))(row, prompt);
			}
			const attempt = (judgeAttempts.get(id) ?? 0) + 1;
			judgeAttempts.set(id, attempt);
			calls.push({ kind: "judge", model, prompt, id, attempt });
			const answer = prompt.split(/^ANSWER:?[ \t]*$/m).at(-1) ?? "";
			return (script.judge ?? (() => judgeReply(0.5)))(row, answer.trim(), attempt);
		},
	};
	return { client, calls };
}
