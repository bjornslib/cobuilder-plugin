import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";
import { closeItem, listClosedItems } from "../attention_notification/closed_item.ts";
import { openQuestion } from "../attention_notification/open_ask.ts";
import { boardView } from "../board_view/board_view.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { conversationView, type Redact } from "../conversation_view/conversation_route.ts";
import { saveCostTarget } from "../cost_target/cost_route.ts";
import { guardGoalExecution } from "../cost_target/stop_at_target.ts";
import { dayRoute } from "../day_report/day_route.ts";
import { confirmStartCard, startCardReason } from "../orchestrator_start/confirm_start.ts";
import { ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import { AnswerSwitchRefused } from "../policy_source/answer_switch.ts";
import type { PolicySource } from "../policy_source/policy_source.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { pressItem } from "./engineer_press.ts";
import { teamFileRoute } from "./team_file_route.ts";
import { bearerMatches, webAnswer } from "./web_channel.ts";
import { webPageState } from "./web_page_state.ts";
import { type PageSettings, saveSettings } from "./web_settings.ts";
import { answerWords, ENGINEER_ENTRY } from "./engineer_input.ts";
import { listenOnSocket } from "./page_socket.ts";

/** `settings` is the config file of the host: `GET /api/state` then shows its values, and `POST /api/settings` writes its models and its repo list. `policy` is the policy file of the host: `GET /api/state` then shows its answer switch. `redact` runs on every text that the conversation view and the board view return. */
export type PageOptions = { host: OversightHost; storeFile: string; token: string; policy?: PolicySource; redact?: Redact; settings?: PageSettings };

export type ServeWebPageOptions = PageOptions & { port: number; hostname?: string };

export type WebGateway = { url: string; port: number; close(): Promise<void> };

const PAGE_DIR = join(import.meta.dirname, "web_page");

const CONTENT_TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
};

function send(res: ServerResponse, status: number, type: string, body: string | Buffer): void {
	res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
	res.end(body);
}

const sendJson = (res: ServerResponse, status: number, value: unknown) => send(res, status, "application/json; charset=utf-8", JSON.stringify(value));

/** One static file of `web_page/`, or 404. A path that leaves the folder, or a file type that the page does not use, is never read. */
async function servePageFile(path: string, res: ServerResponse): Promise<void> {
	let decoded: string;
	try {
		decoded = decodeURIComponent(path === "/" ? "/index.html" : path);
	} catch {
		return send(res, 400, "text/plain", "bad path");
	}
	const file = normalize(join(PAGE_DIR, decoded));
	const type = CONTENT_TYPES[extname(file)];
	if (!file.startsWith(PAGE_DIR + sep) || type === undefined) return send(res, 404, "text/plain", "not found");
	try {
		send(res, 200, type, await readFile(file));
	} catch {
		send(res, 404, "text/plain", "not found");
	}
}

async function bodyOf(req: IncomingMessage): Promise<Buffer> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	return Buffer.concat(chunks);
}

/** `POST /api/answer`: one web answer becomes one host input of the orchestrator. Durable keeps the first input of a request id. An answer to a question item closes it. */
async function admitAnswer(req: IncomingMessage, res: ServerResponse, o: PageOptions): Promise<void> {
	const headers = new Headers();
	for (const [name, value] of Object.entries(req.headers)) if (typeof value === "string") headers.set(name, value);
	const answer = await webAnswer(new Request("http://page/api/answer", { method: "POST", headers, body: new Uint8Array(await bodyOf(req)) }), o.token);
	if (answer === null) return sendJson(res, 400, { error: "The answer needs a text and a request id." });
	const item = answer.itemNumber === undefined ? undefined : await openQuestion(o.host.harness, o.host.storage, answer.itemNumber);
	const lead = answer.childId === undefined ? undefined : o.host.teamLeads().find((entry) => entry.childId === answer.childId);
	const targetId = ownerOf(item ?? lead ?? {}, o.host.orchestratorId);
	const targetGoal = targetId === o.host.orchestratorId ? { orchestratorId: "root" } : { orchestratorId: targetId };
	if (!(await guardGoalExecution(o.host, targetGoal))) {
		return sendJson(res, 409, { error: "This goal is stopped because it reached its cost target. Raise or clear the cost target to continue." });
	}
	await admitHostInput(o.host.harness, targetId, answer.content, answer.requestId, ENGINEER_ENTRY);
	if (item !== undefined) {
		const words = o.host.redact(answerWords(answer.content, item.text ?? ""));
		await closeItem(o.host.harness, item.actionHash, { reason: "answered", by: "engineer", closedAt: o.host.steering.now(), answer: words });
	}
	sendJson(res, 200, { requestId: answer.requestId });
}

/** `GET /api/items/closed`: every closed record, the newest close first. */
function closedItems(o: PageOptions) {
	return redactStrings(o.host.redact, listClosedItems(o.storeFile).sort((a, b) => b.closedAt - a.closedAt));
}

/** `POST /api/item`: the press of the engineer on one attention item, with the JSON body `{ actionHash, decision: "allow" | "deny" }`. */
async function admitPress(req: IncomingMessage, res: ServerResponse, o: PageOptions): Promise<void> {
	let body: unknown;
	try {
		body = JSON.parse((await bodyOf(req)).toString("utf8"));
	} catch {
		body = null;
	}
	const record = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
	const { actionHash, decision } = record;
	if (typeof actionHash !== "string" || actionHash === "" || (decision !== "allow" && decision !== "deny" && decision !== "raise" && decision !== "stop")) {
		return sendJson(res, 400, { error: "The press needs an action hash and allow, deny, raise, or stop." });
	}
	const rawUsd = Object.hasOwn(record, "usd") ? record.usd : record.newUsd;
	const newUsd = decision === "raise" && (rawUsd === null || typeof rawUsd === "number") ? rawUsd : undefined;
	let reason: string | undefined;
	const outcome = await pressItem(o.host, actionHash, decision, (why) => (reason = why), newUsd);
	sendJson(res, 200, { outcome, ...(reason === undefined ? {} : { reason }) });
}

/** `POST /api/policy`: the answer switch of the page, with the JSON body `{ answers: boolean }`. 409 when the policy file is custom or does not load. */
async function admitPolicy(req: IncomingMessage, res: ServerResponse, policy: PolicySource): Promise<void> {
	let body: unknown;
	try {
		body = JSON.parse((await bodyOf(req)).toString("utf8"));
	} catch {
		body = null;
	}
	const answers = (typeof body === "object" && body !== null ? (body as Record<string, unknown>).answers : undefined) as unknown;
	if (typeof answers !== "boolean") return sendJson(res, 400, { error: "The change needs answers as true or false." });
	try {
		sendJson(res, 200, { answerSwitch: await policy.setAnswers(answers, "engineer") });
	} catch (error) {
		if (!(error instanceof AnswerSwitchRefused)) throw error;
		sendJson(res, 409, { error: error.message, answerSwitch: error.state });
	}
}

/** `POST /api/settings`: the models and the repos that the engineer saves. A cause can hold output of the team lead machine, so it is redacted. */
async function admitSettings(req: IncomingMessage, res: ServerResponse, o: PageOptions, settings: PageSettings): Promise<void> {
	const { status, body } = await saveSettings(settings, (await bodyOf(req)).toString("utf8"));
	sendJson(res, status, redactStrings(o.host.redact, body));
}

/** `POST /api/cost-target`: save or clear the dollar budget of a goal. */
async function admitCostTarget(req: IncomingMessage, res: ServerResponse, o: PageOptions): Promise<void> {
	const { status, body } = await saveCostTarget(o.host, o.storeFile, (await bodyOf(req)).toString("utf8"));
	sendJson(res, status, redactStrings(o.host.redact, body));
}

/** `POST /api/start-card`: confirm or reject a proposed co-orchestrator start card. */
async function admitStartCard(req: IncomingMessage, res: ServerResponse, o: PageOptions): Promise<void> {
	let body: unknown;
	try {
		body = JSON.parse((await bodyOf(req)).toString("utf8"));
	} catch {
		body = null;
	}
	const record = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
	const { cardId, hash, decision } = record;
	if (typeof cardId !== "string" || cardId === "" || typeof hash !== "string" || hash === "" || (decision !== "confirm" && decision !== "reject")) {
		return sendJson(res, 400, { error: "The start card needs cardId, hash, and confirm or reject." });
	}
	const outcome = await confirmStartCard(o.host, { cardId, hash, decision });
	const reason = startCardReason(outcome);
	sendJson(res, 200, { outcome, ...(reason === undefined ? {} : { reason }) });
}

async function route(req: IncomingMessage, res: ServerResponse, o: PageOptions): Promise<void> {
	const path = new URL(req.url ?? "/", "http://page").pathname;
	if (!path.startsWith("/api/")) return req.method === "GET" ? servePageFile(path, res) : send(res, 405, "text/plain", "method not allowed");
	if (!bearerMatches(req.headers.authorization, o.token)) return sendJson(res, 401, { error: "The host refused this page." });
	if (path === "/api/state" && req.method === "GET") return sendJson(res, 200, await webPageState(o.host, o.storeFile, o.policy, o.settings));
	if (path === "/api/items/closed" && req.method === "GET") return sendJson(res, 200, closedItems(o));
	const view = (await conversationView(req.method, req.url ?? "/", o)) ?? (await boardView(req.method, req.url ?? "/", o)) ?? (await dayRoute(req.method, path, o)) ?? (await teamFileRoute(req, path, o.host));
	if (view !== null) return sendJson(res, view.status, view.body);
	if (path === "/api/answer" && req.method === "POST") return admitAnswer(req, res, o);
	if (path === "/api/item" && req.method === "POST") return admitPress(req, res, o);
	if (path === "/api/policy" && req.method === "POST" && o.policy !== undefined) return admitPolicy(req, res, o.policy);
	if (path === "/api/settings" && req.method === "POST" && o.settings !== undefined) return admitSettings(req, res, o, o.settings);
	if (path === "/api/cost-target" && req.method === "POST") return admitCostTarget(req, res, o);
	if (path === "/api/start-card" && req.method === "POST") return admitStartCard(req, res, o);
	sendJson(res, 404, { error: "not found" });
}

/**
 * The server of the web page in front of one oversight host: `GET /` and the static files of `web_page/`, `GET /api/state`, the read-only `GET /api/items/closed`, `GET /api/conversations`, `GET /api/conversation/<id>`, `GET /api/board` and `GET /api/board/thread/<id>`, the read-only `GET /api/day/<date>`, `POST /api/answer`, `POST /api/item`, `POST /api/team-file`, `POST /api/team-file/confirm`, `POST /api/policy` when the host has a policy file, and `POST /api/settings` when it has settings.
 * Each API call needs `Authorization: Bearer <token>`, and the page files never hold the token.
 */
function pageServer(o: PageOptions): Server {
	return createServer((req, res) => {
		route(req, res, o).catch((error: unknown) => {
			if (!res.headersSent) sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
			else res.end();
		});
	});
}

async function closeServer(server: Server): Promise<void> {
	const closed = Promise.withResolvers<void>();
	server.closeAllConnections();
	server.close((error) => (error === undefined ? closed.resolve() : closed.reject(error)));
	await closed.promise;
}

/** Serve the web page on TCP, on 127.0.0.1 unless `hostname` says otherwise. */
export async function serveWebPage(o: ServeWebPageOptions): Promise<WebGateway> {
	const hostname = o.hostname ?? "127.0.0.1";
	const server = pageServer(o);
	const listening = Promise.withResolvers<void>();
	server.once("error", listening.reject);
	server.listen(o.port, hostname, listening.resolve);
	await listening.promise;
	const { port } = server.address() as AddressInfo;
	return { url: `http://${hostname}:${port}/`, port, close: () => closeServer(server) };
}

/** Serve the web page on the Unix socket `socket` of mode 600, and open no TCP port. */
export async function serveWebPageOnSocket(o: PageOptions, socket: string): Promise<{ close(): Promise<void> }> {
	const server = pageServer(o);
	await listenOnSocket(server, socket);
	return { close: () => closeServer(server) };
}
