import type { DeciderRule } from "../../../core/policy_execution/policy_file.ts";

export type DeciderAnswer = "ALLOW" | "ASK" | "DENY";

const ANSWERS: readonly unknown[] = ["ALLOW", "ASK", "DENY"];

/**
 * Read the parsed body of a decider's answer (contracts.md, "The decider contract"). `verdict` is read first, and a `verdict` that is not
 * ALLOW, ASK, or DENY gives ASK. With no `verdict`, a number `allow_probability` from 0 to 1 gives ALLOW at or above `allow_at`, DENY under `deny_at`, and ASK between.
 * Any other body gives ASK. `detail` says why, and it never repeats text of the body.
 */
export function answerOf(body: unknown, rule: DeciderRule): { answer: DeciderAnswer; detail: string } {
	if (typeof body !== "object" || body === null || Array.isArray(body)) return { answer: "ASK", detail: "the answer is not a JSON object" };
	if ("verdict" in body) {
		const { verdict } = body;
		return ANSWERS.includes(verdict) ? { answer: verdict as DeciderAnswer, detail: `verdict ${String(verdict)}` } : { answer: "ASK", detail: "unknown verdict" };
	}
	const { allow_probability: probability } = body as { allow_probability?: unknown };
	if (typeof probability !== "number" || !(probability >= 0 && probability <= 1)) return { answer: "ASK", detail: "the answer has no verdict and no allow_probability from 0 to 1" };
	if (probability >= rule.allow_at) return { answer: "ALLOW", detail: `allow_probability ${probability}` };
	if (rule.deny_at !== undefined && probability < rule.deny_at) return { answer: "DENY", detail: `allow_probability ${probability}` };
	return { answer: "ASK", detail: `allow_probability ${probability}` };
}
