import type { DeciderRule } from "../../../core/policy_execution/policy_file.ts";
import { answerOf, type DeciderAnswer } from "./decider_answer.ts";
import type { DeciderRequest } from "./decider_request.ts";

/** What one call of a decider gave: the url without query string and credentials, the answer, why, and how long the call took (ms). */
export type DeciderOutcome = { url: string; answer: DeciderAnswer; detail: string; latencyMs: number };

/** What the call needs from the host: `fetch`, the environment that holds the key of `auth_env`, and the clock (ms). */
export type DeciderDeps = { fetch: typeof fetch; env: Record<string, string | undefined>; now(): number };

/** The url as an outcome shows it: no query string, no fragment, no user, no password. */
function publicUrl(raw: string): string {
	try {
		const url = new URL(raw);
		url.search = "";
		url.hash = "";
		url.username = "";
		url.password = "";
		return url.toString();
	} catch {
		return "an invalid url";
	}
}

/** The url for the call: the url of the rule, with a user and a password moved to a Basic header, because `fetch` refuses credentials in a url. */
function target(raw: string): { url: string; basic?: string } {
	try {
		const url = new URL(raw);
		const { username, password } = url;
		url.username = "";
		url.password = "";
		return username === "" && password === "" ? { url: url.toString() } : { url: url.toString(), basic: Buffer.from(`${decodeURIComponent(username)}:${decodeURIComponent(password)}`).toString("base64") };
	} catch {
		return { url: raw };
	}
}

const isTimeout = (error: unknown) => error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

/** A network error as a detail: the code of its cause, never its message, which can name the url. */
function networkDetail(error: unknown): string {
	const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
	return `network error (${typeof cause?.code === "string" ? cause.code : error instanceof Error ? error.name : "unknown"})`;
}

/**
 * Ask a decider: one POST of `request` as JSON to `rule.url`, with `Authorization: Bearer <value of the auth_env variable>` when the rule has `auth_env`,
 * and a timeout of `rule.timeout_ms`. It never throws, and it never gives ALLOW for a failure: a timeout, a network error, a status that is not 2xx,
 * a body that is not JSON, an unknown answer, and an unset `auth_env` variable (no call is made) each give ASK. No key appears in the outcome.
 */
export async function askDecider(rule: DeciderRule, request: DeciderRequest, deps: DeciderDeps): Promise<DeciderOutcome> {
	const started = deps.now();
	const url = publicUrl(rule.url);
	const outcome = (answer: DeciderAnswer, detail: string): DeciderOutcome => ({ url, answer, detail, latencyMs: Math.max(0, deps.now() - started) });
	const headers: Record<string, string> = { "content-type": "application/json" };
	const { url: callUrl, basic } = target(rule.url);
	if (basic !== undefined) headers.authorization = `Basic ${basic}`;
	if (rule.auth_env !== undefined) {
		const key = deps.env[rule.auth_env];
		if (key === undefined || key === "") return outcome("ASK", `the variable ${rule.auth_env} is not set, so no call was made`);
		headers.authorization = `Bearer ${key}`;
	}
	try {
		const response = await deps.fetch(callUrl, { method: "POST", headers, body: JSON.stringify(request), signal: AbortSignal.timeout(rule.timeout_ms) });
		if (!response.ok) return outcome("ASK", `status ${response.status}`);
		const text = await response.text();
		let body: unknown;
		try {
			body = JSON.parse(text);
		} catch {
			return outcome("ASK", "the body is not JSON");
		}
		const { answer, detail } = answerOf(body, rule);
		return outcome(answer, detail);
	} catch (error) {
		return outcome("ASK", isTimeout(error) ? `timeout after ${rule.timeout_ms} ms` : networkDetail(error));
	}
}
