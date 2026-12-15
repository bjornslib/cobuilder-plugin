// The reference decider: a small local service that answers the decider contract of policy-deciders with one JSON-only model call.
// Run: `node decider_server.ts --port <p> [--model <name>] [--auth-env <NAME>]`. The service listens on 127.0.0.1 only. See run.md.
// A failed or unclear model call gives ASK, never ALLOW. No answer, error, or log line holds the key, the action text, or an error message of the model call.
import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { DeciderRequest } from "../../hosts/durable/decider_call/decider_request.ts";
import { DEFAULT_DECIDER_MODEL, deciderModel, type ModelClient } from "./decider_model.ts";

export type Verdict = "ALLOW" | "ASK" | "DENY";
export type StartOptions = { port: number; hostname?: string; model: ModelClient; authEnv?: string };
export type RunningDecider = { url: string; close(): Promise<void> };

const VERDICTS: readonly unknown[] = ["ALLOW", "ASK", "DENY"];
const MAX_BODY_BYTES = 1_000_000;
/** The label that `decide` gives the model client. The model client holds the model name. */
const MODEL_LABEL = "decider";
const PROMPT = readFileSync(new URL("./decider_prompt.md", import.meta.url), "utf8");

/** The prompt for one request. One pass over the template, so text of the request that looks like a placeholder is never filled in. */
function promptOf(request: DeciderRequest): string {
	const { action, reading } = request;
	const values: Record<string, string> = {
		action_kind: action.kind,
		child_id: action.child_id,
		action_text: action.text,
		stop_kind: reading.stop_kind ?? "unknown",
		status: String(reading.status),
		priority: String(reading.priority),
		needs_human: String(reading.needs_human),
		abstain: String(reading.abstain),
		score_holds: String(reading.score_holds),
		summary: reading.summary,
		last_response: request.last_response,
	};
	return PROMPT.replace(/\{\{(\w+)\}\}/g, (whole, key: string) => values[key] ?? whole);
}

/** The verdict in a model reply: JSON alone, or JSON inside one code fence. Any other reply, and any verdict that is not ALLOW, ASK, or DENY, gives ASK. */
function verdictOf(reply: string): Verdict {
	const text = reply.trim();
	const fenced = /^```[A-Za-z]*[ \t]*\r?\n([\s\S]*?)\r?\n?```$/.exec(text);
	try {
		const parsed: unknown = JSON.parse(fenced === null ? text : (fenced[1] ?? ""));
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return "ASK";
		const { verdict } = parsed as { verdict?: unknown };
		return VERDICTS.includes(verdict) ? (verdict as Verdict) : "ASK";
	} catch {
		return "ASK";
	}
}

/** Decide one request: one prompt to the model, and its verdict. It never throws, and a failed model call gives ASK. */
export async function decide(request: DeciderRequest, model: ModelClient): Promise<{ verdict: Verdict }> {
	try {
		return { verdict: verdictOf(await model.complete(MODEL_LABEL, promptOf(request))) };
	} catch {
		return { verdict: "ASK" };
	}
}

const isText = (value: unknown): value is string => typeof value === "string";

/** True when `body` holds every field that the prompt uses. */
function isDeciderRequest(body: unknown): body is DeciderRequest {
	const { action, reading, last_response: last } = (body ?? {}) as Partial<Record<"action" | "reading" | "last_response", Record<string, unknown>>>;
	return (
		isText(last) &&
		typeof action === "object" && action !== null && isText(action.kind) && isText(action.child_id) && isText(action.text) &&
		typeof reading === "object" && reading !== null && isText(reading.summary)
	);
}

function send(response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
	response.writeHead(status, { "content-type": "application/json", ...headers });
	response.end(JSON.stringify(body));
}

/** True when the request holds `Authorization: Bearer <key>` and `key` is the value of the variable `authEnv`. An unset or empty variable never matches. */
function bearerHolds(request: IncomingMessage, authEnv: string): boolean {
	const key = process.env[authEnv];
	const given = /^Bearer (.+)$/i.exec(request.headers.authorization ?? "")?.[1];
	if (key === undefined || key === "" || given === undefined) return false;
	const digest = (text: string) => createHash("sha256").update(text).digest();
	return timingSafeEqual(digest(given), digest(key));
}

/** The body of the request as text, or null when it is over the size limit. */
async function bodyOf(request: IncomingMessage): Promise<string | null> {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of request) {
		size += (chunk as Buffer).length;
		if (size > MAX_BODY_BYTES) return null;
		chunks.push(chunk as Buffer);
	}
	return Buffer.concat(chunks).toString("utf8");
}

async function handleDecide(request: IncomingMessage, response: ServerResponse, options: StartOptions): Promise<void> {
	if (options.authEnv !== undefined && !bearerHolds(request, options.authEnv)) return send(response, 401, { error: "unauthorized" });
	const text = await bodyOf(request);
	if (text === null) return send(response, 413, { error: "the body is too large" });
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		return send(response, 400, { error: "the body is not JSON" });
	}
	if (!isDeciderRequest(body)) return send(response, 400, { error: "the body is not a decider request" });
	send(response, 200, await decide(body, options.model));
}

function route(request: IncomingMessage, response: ServerResponse, options: StartOptions): Promise<void> | void {
	const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
	if (path === "/health") return request.method === "GET" ? send(response, 200, { ok: true }) : send(response, 405, { error: "method not allowed" }, { allow: "GET" });
	if (path !== "/decide") return send(response, 404, { error: "not found" });
	if (request.method !== "POST") return send(response, 405, { error: "method not allowed" }, { allow: "POST" });
	return handleDecide(request, response, options);
}

/** Start the service. `port` 0 picks a free port. `url` is the base url, such as `http://127.0.0.1:62610`, and `POST /decide` sits below it. */
export function startDeciderServer(options: StartOptions): Promise<RunningDecider> {
	const server: Server = createServer((request, response) => {
		Promise.resolve(route(request, response, options)).catch(() => {
			if (!response.headersSent) send(response, 500, { error: "internal error" });
			else response.end();
		});
	});
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(options.port, options.hostname ?? "127.0.0.1", () => {
			const { address, port } = server.address() as AddressInfo;
			resolve({
				url: `http://${address}:${port}`,
				close: () => new Promise<void>((done) => {
					server.close(() => done());
					server.closeAllConnections();
				}),
			});
		});
	});
}

const DEFAULT_PORT = 62610;
const USAGE = "Usage: node decider_server.ts [--port <p>] [--model <name>] [--auth-env <NAME>]";

async function main(args: string[]): Promise<number> {
	let values: { port?: string; model?: string; "auth-env"?: string };
	try {
		values = parseArgs({ args, options: { port: { type: "string" }, model: { type: "string" }, "auth-env": { type: "string" } } }).values;
	} catch {
		console.error(USAGE);
		return 2;
	}
	const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
	if (!Number.isInteger(port) || port < 0 || port > 65535) {
		console.error(USAGE);
		return 2;
	}
	let model: ModelClient;
	try {
		model = deciderModel(values.model ?? DEFAULT_DECIDER_MODEL);
	} catch (error) {
		console.error(error instanceof Error ? error.message : "the model client did not start");
		return 2;
	}
	const authEnv = values["auth-env"];
	const server = await startDeciderServer({ port, model, ...(authEnv === undefined ? {} : { authEnv }) });
	console.log(`Reference decider at ${server.url}/decide (model ${values.model ?? DEFAULT_DECIDER_MODEL})`);
	process.once("SIGINT", () => void server.close().then(() => process.exit(0)));
	process.once("SIGTERM", () => void server.close().then(() => process.exit(0)));
	return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
