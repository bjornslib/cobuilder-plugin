import { timingSafeEqual } from "node:crypto";
import { inertText } from "./inert_text.ts";

/** One answer of the engineer from the web page: the content for the orchestrator, and the request id that Durable keeps once. `itemNumber` names the item that it answers. */
export type WebAnswer = { content: string; requestId: string; itemNumber?: number; childId?: string };

/** The opening of a web answer in the input of the orchestrator. The page shows the text after it. */
export const WEB_ANSWER_INTRO = "The engineer writes on the web page";

/** True when `authorization` is `Bearer <token>`. The compare takes the same time for every token of the same length. */
export function bearerMatches(authorization: string | null | undefined, token: string): boolean {
	const found = /^Bearer (.+)$/.exec(authorization ?? "");
	if (found === null || token === "") return false;
	const [given, expected] = [Buffer.from(found[1] as string), Buffer.from(token)];
	return given.length === expected.length && timingSafeEqual(given, expected);
}

const nonBlank = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/**
 * The content of a web answer. With `childId`, it names the team lead that the answer is about. The id of an item is the one that the model named in its
 * steer, so it is made inert: no word of it can grant.
 */
export function webAnswerContent(text: string, childId?: string): string {
	return childId === undefined ? `${WEB_ANSWER_INTRO}: ${text}` : `${WEB_ANSWER_INTRO} about team lead ${inertText(childId).replace(/\s+/g, " ")}: ${text}`;
}

/**
 * Read one answer that the page posts: a POST with `Authorization: Bearer <token>` and the JSON body `{ text, requestId, childId?, itemNumber? }`.
 * Returns the content for the orchestrator and the request id `web:<requestId>`, so a retry of the page keeps its id.
 * A missing or wrong token, another method, a blank text or request id, or a bad body gives null.
 */
export async function webAnswer(req: Request, token: string): Promise<WebAnswer | null> {
	if (req.method !== "POST" || !bearerMatches(req.headers.get("authorization"), token)) return null;
	let body: unknown;
	try {
		body = await req.json();
	} catch {
		return null;
	}
	if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
	const { text, requestId, childId, itemNumber } = body as Record<string, unknown>;
	if (!nonBlank(text) || !nonBlank(requestId)) return null;
	if (childId !== undefined && !nonBlank(childId)) return null;
	const named = { ...(typeof itemNumber === "number" ? { itemNumber } : {}), ...(childId === undefined ? {} : { childId }) };
	return { content: webAnswerContent(text, childId), requestId: `web:${requestId}`, ...named };
}
