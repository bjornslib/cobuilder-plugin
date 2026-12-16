import { afterEach, describe, expect, it } from "vitest";
import { bearer, closeScenes, entriesOf, listConversations, openOtherLeadItem, openScene, type Redact, storeCounts } from "../test_support/conversation_view_scene.ts";

// Slice 25, the conversation view: the guard of the routes, the read that leaves the store as it is, and the redact function of the routes.

afterEach(closeScenes);

const ROUTES = ["/api/conversations", "/api/conversation/1", "/api/conversation/1?after=2"];

describe("the page token", () => {
	it("refuses a request without the token, or with a wrong one: 401, and no entry in the body", async () => {
		const scene = await openScene("blocked");
		const paths = [...ROUTES, `/api/conversation/${scene.host.orchestratorId}`];
		// A route that does not exist also gives 401 before it is routed, so each path must first be a real route.
		for (const path of ["/api/conversations", `/api/conversation/${scene.host.orchestratorId}`]) expect((await fetch(`${scene.base}${path}`, { headers: bearer() })).status, path).toBe(200);
		for (const path of paths) {
			for (const headers of [{}, bearer("conversation-token-0000000000")]) {
				const res = await fetch(`${scene.base}${path}`, { headers });
				expect(res.status, path).toBe(401);
				expect(await res.text(), path).not.toContain("steer_team_lead");
			}
		}
	});

	it("answers 200 with the token", async () => {
		const scene = await openScene("blocked");
		expect((await fetch(`${scene.base}/api/conversations`, { headers: bearer() })).status).toBe(200);
		expect((await fetch(`${scene.base}/api/conversation/${scene.host.orchestratorId}`, { headers: bearer() })).status).toBe(200);
	});
});

describe("a read of the view", () => {
	it("leaves each table of the store as it was", async () => {
		const scene = await openScene("blocked");
		await openOtherLeadItem(scene);
		const before = storeCounts(scene.storeFile);
		for (const conversation of await listConversations(scene.base)) {
			await entriesOf(scene.base, conversation.id);
			await entriesOf(scene.base, conversation.id, 1);
		}
		expect(storeCounts(scene.storeFile)).toEqual(before);
	});

	it("takes no write: POST to a route of the view is not an answer", async () => {
		const scene = await openScene("blocked");
		const before = storeCounts(scene.storeFile);
		for (const path of ["/api/conversations", `/api/conversation/${scene.host.orchestratorId}`]) {
			expect((await fetch(`${scene.base}${path}`, { headers: bearer() })).status, `GET ${path}`).toBe(200);
			const res = await fetch(`${scene.base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...bearer() }, body: "{}" });
			expect(res.status, path).toBeGreaterThanOrEqual(400);
		}
		expect(storeCounts(scene.storeFile)).toEqual(before);
	});
});

describe("the redact function of the routes", () => {
	// The fake redactor wraps each text, so that every text of a response shows that it went through the function.
	const wrap: Redact = (text) => `«${text}»`;

	it("makes every returned text, the tool arguments and results too, the output of the function for the text that the view shows without it", async () => {
		const scene = await openScene("blocked");
		await openOtherLeadItem(scene);
		const redacted = await scene.serve(wrap);
		for (const conversation of await listConversations(scene.base)) {
			const plain = await entriesOf(scene.base, conversation.id);
			const wrapped = await entriesOf(redacted, conversation.id);
			expect(plain.length, conversation.id).toBeGreaterThan(0);
			expect(wrapped, conversation.id).toEqual(plain.map((entry) => ({ ...entry, text: wrap(entry.text) })));
		}
		const kinds = new Set((await entriesOf(redacted, scene.host.orchestratorId)).map((entry) => entry.kind));
		expect([...kinds]).toEqual(expect.arrayContaining(["tool-call", "tool-result", "attention"]));
	});

	it("redacts the title of each conversation", async () => {
		const scene = await openScene("blocked");
		const redacted = await scene.serve(wrap);
		const plain = await listConversations(scene.base);
		expect(await listConversations(redacted)).toEqual(plain.map((conversation) => ({ ...conversation, title: wrap(conversation.title) })));
	});

	it("keeps a secret of the store out of every response when the function removes it", async () => {
		const scene = await openScene("blocked");
		const secrets = ["linter", "marks", "reader queue"];
		const remove: Redact = (text) => secrets.reduce((kept, secret) => kept.replaceAll(secret, "[secret]"), text);
		const redacted = await scene.serve(remove);
		const bodies = async (base: string) => {
			const list = await listConversations(base);
			return JSON.stringify([list, ...(await Promise.all(list.map((conversation) => entriesOf(base, conversation.id))))]);
		};
		const plain = await bodies(scene.base);
		for (const secret of secrets) expect(plain, `the store holds ${secret}`).toContain(secret);
		const hidden = await bodies(redacted);
		for (const secret of secrets) expect(hidden, secret).not.toContain(secret);
		expect(hidden).toContain("[secret]");
	});

	it("leaves the view as it is when the route has no function", async () => {
		const scene = await openScene("blocked");
		const entries = await entriesOf(scene.base, scene.host.orchestratorId);
		expect(entries.find((entry) => entry.kind === "attention")?.text).toContain("Also run the linter.");
		expect((await listConversations(scene.base))[1]?.title).toBe("Fix the reader queue");
	});
});
