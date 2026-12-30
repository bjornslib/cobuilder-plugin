// The routes of a team file. `POST /api/team-file` takes the raw text and gives the card of the job. `POST /api/team-file/confirm` starts that job once.
import type { IncomingMessage } from "node:http";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import { MAX_TEAM_FILE_BYTES } from "../team_file/team_file.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";

type TeamFileHost = Pick<OversightHost, "teamCards" | "startConfirmedJob" | "redact">;
type Answer = { status: number; body: unknown };

/** A JSON string can take six bytes for one byte of the file, and the hash and the field names need a few more. */
const MAX_CONFIRM_BYTES = MAX_TEAM_FILE_BYTES * 6 + 1_024;

/** The body as text, or null when it is longer than `limit` bytes. The rest of a long body is read and dropped, so the answer reaches the page. */
async function textOfBody(req: IncomingMessage, limit: number): Promise<string | null> {
	const chunks: Buffer[] = [];
	let bytes = 0;
	for await (const chunk of req) {
		bytes += (chunk as Buffer).length;
		if (bytes <= limit) chunks.push(chunk as Buffer);
	}
	return bytes > limit ? null : Buffer.concat(chunks).toString("utf8");
}

const tooLong: Answer = { status: 413, body: { error: `A team file holds at most ${MAX_TEAM_FILE_BYTES} bytes.` } };

/** A cause can hold output of the team lead machine, so it is redacted. */
const refused = (host: TeamFileHost, status: number, error: unknown): Answer => ({ status, body: { error: host.redact((error as Error).message) } });

async function cardAnswer(req: IncomingMessage, host: TeamFileHost): Promise<Answer> {
	const text = await textOfBody(req, MAX_TEAM_FILE_BYTES);
	if (text === null) return tooLong;
	try {
		return { status: 200, body: redactStrings(host.redact, { card: await host.teamCards.card(text) }) };
	} catch (error) {
		return refused(host, 400, error);
	}
}

async function confirmAnswer(req: IncomingMessage, host: TeamFileHost): Promise<Answer> {
	const raw = await textOfBody(req, MAX_CONFIRM_BYTES);
	if (raw === null) return tooLong;
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		body = null;
	}
	const { text, hash } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
	if (typeof text !== "string" || typeof hash !== "string") return { status: 400, body: { error: "The confirm needs the file text and the hash of its card." } };
	try {
		const { childId } = await host.startConfirmedJob(await host.teamCards.confirm(text, hash));
		return { status: 200, body: { childId } };
	} catch (error) {
		return refused(host, 409, error);
	}
}

/** The answer of a team file route, or null for another request. */
export async function teamFileRoute(req: IncomingMessage, path: string, host: TeamFileHost): Promise<Answer | null> {
	if (req.method !== "POST") return null;
	if (path === "/api/team-file") return cardAnswer(req, host);
	return path === "/api/team-file/confirm" ? confirmAnswer(req, host) : null;
}
