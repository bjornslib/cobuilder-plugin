import { describe, expect, it } from "vitest";
import { loadWebAnswer } from "../test_support/web_channel_modules.ts";

// Slice 16, the web page: webAnswer reads one answer that the page posts. It is a pure function of the request and the token.

const TOKEN = "page-token-5f2c9a1e7b3d";
const URL_OF_ANSWER = "http://127.0.0.1:62600/api/answer";

function answerRequest(body: unknown, init: { method?: string; authorization?: string | null } = {}): Request {
	const headers = new Headers({ "content-type": "application/json" });
	const authorization = init.authorization === undefined ? `Bearer ${TOKEN}` : init.authorization;
	if (authorization !== null) headers.set("authorization", authorization);
	const method = init.method ?? "POST";
	return new Request(URL_OF_ANSWER, { method, headers, ...(method === "GET" || method === "HEAD" ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });
}

async function answerOf(req: Request) {
	const webAnswer = await loadWebAnswer();
	return await webAnswer(req, TOKEN);
}

describe("webAnswer with the page token", () => {
	it("gives the text as the content, and the request id of the page prefixed web:", async () => {
		const answer = await answerOf(answerRequest({ text: "Keep the marks in the session store.", requestId: "msg-41" }));
		expect(answer).not.toBeNull();
		expect(answer?.content).toContain("Keep the marks in the session store.");
		expect(answer?.requestId).toBe("web:msg-41");
	});

	it("names the team lead in the content when the body names a childId", async () => {
		const answer = await answerOf(answerRequest({ text: "Stop after the tests pass.", requestId: "msg-42", childId: "team-lead-7" }));
		expect(answer?.content).toContain("Stop after the tests pass.");
		expect(answer?.content).toContain("team-lead-7");
		expect(answer?.requestId).toBe("web:msg-42");
	});

	it("keeps the same request id for a retry of the same message", async () => {
		const first = await answerOf(answerRequest({ text: "Run the linter.", requestId: "msg-43" }));
		const retry = await answerOf(answerRequest({ text: "Run the linter.", requestId: "msg-43" }));
		expect(retry?.requestId).toBe(first?.requestId);
	});
});

describe("webAnswer refuses", () => {
	it.each([
		["a missing Authorization header", null],
		["a wrong token", "Bearer page-token-0000000000"],
		["a token of another length", "Bearer short"],
		["the token without the Bearer scheme", TOKEN],
		["an empty Bearer", "Bearer "],
	])("%s: null", async (_name, authorization) => {
		expect(await answerOf(answerRequest({ text: "Run the linter.", requestId: "msg-50" }, { authorization }))).toBeNull();
	});

	it.each(["GET", "PUT"])("a %s request: null", async (method) => {
		expect(await answerOf(answerRequest({ text: "Run the linter.", requestId: "msg-51" }, { method }))).toBeNull();
	});

	it.each([
		["a blank text", { text: "   \n ", requestId: "msg-52" }],
		["an empty text", { text: "", requestId: "msg-53" }],
		["no text", { requestId: "msg-54" }],
		["a text that is not a string", { text: 42, requestId: "msg-55" }],
		["no requestId", { text: "Run the linter." }],
		["a blank requestId", { text: "Run the linter.", requestId: "  " }],
		["a body that is not JSON", "text=Run the linter"],
		["a JSON body that is not an object", ["Run the linter."]],
	])("%s: null", async (_name, body) => {
		expect(await answerOf(answerRequest(body))).toBeNull();
	});
});
