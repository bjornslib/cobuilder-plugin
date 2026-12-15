import { expect } from "vitest";

/**
 * The pinned contract of probes/reference_decider/decider_server.ts (policy-deciders slice 5, epic-E3-design.md "Types & Signatures").
 *
 * `startDeciderServer({ port, hostname?, model, authEnv? })` listens on 127.0.0.1 and gives `{ url, close }`. `POST /decide` takes a DeciderRequest and answers
 * `{ verdict }`. `GET /health` answers `{ ok: true }`. When `authEnv` names a set variable, `POST /decide` needs `Authorization: Bearer <value>` and answers 401 otherwise.
 * `decide(request, model)` sends one prompt to the model, and it gives ASK for a failed call, a reply that is not JSON, and an unknown verdict.
 */
export type ModelClient = { complete(model: string, prompt: string): Promise<string> };
export type Verdict = "ALLOW" | "ASK" | "DENY";
export type DeciderRequest = {
	version: 1;
	rule_id: string;
	action: { kind: string; child_id: string; text: string };
	reading: { stop_kind?: string; status: string | null; priority: string | null; needs_human: boolean; abstain: boolean; score_holds: boolean; summary: string };
	last_response: string;
};
export type ServerOptions = { port: number; hostname?: string; model: ModelClient; authEnv?: string };
export type RunningDecider = { url: string; close(): Promise<void> };

// The contract of slice 4, which the contract tests run against the server.
export type DeciderRule = { url: string; timeout_ms: number; auth_env?: string; allow_at: number; deny_at?: number };
export type DeciderOutcome = { url: string; answer: Verdict; detail: string; latencyMs: number };
export type DeciderDeps = { fetch: typeof fetch; env: Record<string, string | undefined>; now(): number };

export async function exportOf<T>(specifier: string, name: string): Promise<T> {
	// A variable specifier keeps a missing module a failing assertion, not an import error.
	const loaded: Record<string, unknown> = await import(/* @vite-ignore */ specifier).catch((error: unknown) => {
		if (/Cannot find module|Failed to load url|Failed to resolve/i.test(String(error))) return {};
		throw error;
	});
	expect(typeof loaded[name], `${specifier} must export ${name}`).toBe("function");
	return loaded[name] as T;
}

export const loadStartDeciderServer = () => exportOf<(options: ServerOptions) => Promise<RunningDecider>>("../decider_server.ts", "startDeciderServer");
export const loadDecide = () => exportOf<(request: DeciderRequest, model: ModelClient) => Promise<{ verdict: Verdict }>>("../decider_server.ts", "decide");
export const loadAskDecider = () =>
	exportOf<(rule: DeciderRule, request: DeciderRequest, deps: DeciderDeps) => Promise<DeciderOutcome>>("../../../hosts/durable/decider_call/decider_call.ts", "askDecider");

/** Tokens that no prompt template holds, so that a test can find them in the prompt that the model saw. */
export const ACTION_TEXT = "ACTIONTOKEN-4471 Use the session store for the marks.";
export const SUMMARY_TEXT = "SUMMARYTOKEN-8820 The reader is done and the tests pass.";
export const LAST_RESPONSE_TEXT = "LASTRESPONSETOKEN-1936 All checks passed.";

export const sampleRequest = (): DeciderRequest => ({
	version: 1,
	rule_id: "orchestrator-reply-decide",
	action: { kind: "reply", child_id: "team-lead-7", text: ACTION_TEXT },
	reading: { stop_kind: "turn_end", status: "done", priority: "P2", needs_human: false, abstain: false, score_holds: true, summary: SUMMARY_TEXT },
	last_response: LAST_RESPONSE_TEXT,
});

export type StubModel = ModelClient & { calls: { model: string; prompt: string }[] };

/** A model that gives `reply` (or throws it, when it is an Error) and records each call. */
export function stubModel(reply: string | Error): StubModel {
	const calls: StubModel["calls"] = [];
	return {
		calls,
		async complete(model, prompt) {
			calls.push({ model, prompt });
			if (reply instanceof Error) throw reply;
			return reply;
		},
	};
}

export const verdictReply = (verdict: string): string => JSON.stringify({ verdict });
