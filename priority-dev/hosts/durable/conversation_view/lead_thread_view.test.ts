import { describe, expect, it } from "vitest";
import { testClock } from "../board_wake/wake_host.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { B, NAME_OF_B, NOT_WAITING, openWaiting, postsWith, setReplyRule, steer, type Waiting } from "../steer_delivery/by_name_scene.ts";
import { allEntries, threadOf, viewOf } from "../test_support/lead_view_scene.ts";
import { TOKEN, TOKEN_NAME } from "../test_support/secret_sharing_modules.ts";
import { textsOf } from "../test_support/transcript_reader.ts";

// openrig-borrowings slice 3 (ADR-0065): the conversation of a team lead is its lead thread, in order, each entry with its author.

const TIMEOUT = 60_000;
const MARKER = `[secret:${TOKEN_NAME}]`;

/** The host with one steer to lead B, so the test knows the thread of B. */
async function steered(first = "Start on the parser.") {
	const h = await openWaiting();
	await steer(h, NAME_OF_B, first);
	const threadId = String((await postsWith(h, first))[0]?.threadId);
	return { h, threadId, base: await viewOf(h.oversight, h.store) };
}

const reply = (h: Waiting, childId: string, threadId: string, text: string) => h.call(childId, { action: "reply", thread_id: threadId, text });
const inputsOf = (h: Waiting) => textsOf(h.oversight.harness, h.oversight.orchestratorId, "user");

describe("the conversation of a team lead", () => {
	it("shows each steer, report, post of the orchestrator, and stop once, in order, with its author", { timeout: TIMEOUT }, async () => {
		const { h, threadId, base } = await steered();
		await reply(h, B, threadId, "Half of the parser is done.");
		await h.orchestratorPost({ action: "reply", thread_id: threadId, text: "Then the writer." });
		await reply(h, "team-lead-7", threadId, "I hold the lock of the writer.");
		await h.stop(B, NOT_WAITING);
		await threadOf(base, B, 5);
		await steer(h, B, "Now the tests.");

		const thread = await threadOf(base, B, 6);
		expect(thread.map(({ kind, author, text }) => [kind, author, text])).toEqual([
			["message", "own orchestrator", "Start on the parser."],
			["report", "team lead", "Half of the parser is done."],
			["message", "own orchestrator", "Then the writer."],
			["report", "team lead", "I hold the lock of the writer."],
			["stop", "team lead", "I stopped."],
			["message", "own orchestrator", "Now the tests."],
		]);
		expect(thread.filter((entry) => entry.author === "team lead").map((entry) => entry.name)).toEqual([NAME_OF_B, "lead-7", NAME_OF_B]);
		const all = await allEntries(base, B);
		expect(all.map((entry) => entry.n)).toEqual(all.map((_, at) => at + 1));
		for (const text of ["Start on the parser.", "Now the tests."]) expect(all.filter((entry) => entry.text.includes(text)), text).toHaveLength(1);
		const orchestrator = await allEntries(base, h.oversight.orchestratorId);
		expect(orchestrator.filter((entry) => ["message", "report", "stop"].includes(entry.kind))).toEqual([]);
	});

	it("shows a steer of more bytes than one board post holds as one message with its whole text", { timeout: TIMEOUT }, async () => {
		const long = `Long ${"abcdefg ".repeat(10_000)}end.`;
		const h = await openWaiting();
		await steer(h, NAME_OF_B, long);
		const base = await viewOf(h.oversight, h.store);
		const thread = await threadOf(base, B, 1);
		expect(thread.map((entry) => entry.text.length)).toEqual([long.length]);
		expect(thread[0]?.text === long).toBe(true);
	});

	it("gives a new post of the lead after the last number that the page has, and the post starts no turn of the orchestrator", { timeout: TIMEOUT }, async () => {
		const { h, threadId, base } = await steered();
		const before = await allEntries(base, B);
		const inputs = await inputsOf(h);
		await reply(h, B, threadId, "The parser is done.");
		h.clock.advance(5000);
		const added = await allEntries(base, B, before.length);
		expect(added.map(({ n, kind, text }) => [n, kind, text])).toEqual([[before.length + 1, "report", "The parser is done."]]);
		expect(await inputsOf(h)).toEqual(inputs);
	});

});

describe("a post in the conversation of a team lead", () => {
	it("shows a held steer as a message only after the engineer allows it, once", { timeout: TIMEOUT }, async () => {
		const { h, base } = await steered();
		setReplyRule(h.store, "ASK");
		await steer(h, NAME_OF_B, "Rebase on main.");
		const held = await threadOf(base, B, 1);
		expect(held.map((entry) => entry.text), "while the steer is held").toEqual(["Start on the parser."]);
		expect(await pressItem(h.oversight, String((await h.items())[0]?.actionHash), "allow")).toBe("sent");
		const thread = await threadOf(base, B, 2);
		expect(thread.map(({ kind, author, text }) => [kind, author, text]).at(-1)).toEqual(["message", "own orchestrator", "Rebase on main."]);
		expect((await allEntries(base, B)).filter((entry) => entry.kind !== "authorization" && entry.text.includes("Rebase on main."))).toHaveLength(1);
	});

	it("shows nothing of a held steer that the engineer denies", { timeout: TIMEOUT }, async () => {
		const { h, base } = await steered();
		setReplyRule(h.store, "ASK");
		await steer(h, NAME_OF_B, "Push to main.");
		await pressItem(h.oversight, String((await h.items())[0]?.actionHash), "deny");
		expect((await threadOf(base, B, 1)).map((entry) => entry.text)).toEqual(["Start on the parser."]);
		expect((await allEntries(base, B)).filter((entry) => entry.text.includes("Push to main."))).toEqual([]);
	});

	it("gives post text as it was written, with each vault value as its marker", { timeout: TIMEOUT }, async () => {
		const { h, threadId, base } = await steered();
		await steer(h, NAME_OF_B, `Use ${TOKEN} once.`);
		await reply(h, B, threadId, `<script>alert("x")</script> ${TOKEN}`);
		await h.orchestratorPost({ action: "reply", thread_id: threadId, text: `Not ${TOKEN} again.` });
		const thread = await threadOf(base, B, 4);
		expect(thread.map((entry) => entry.text)).toEqual(["Start on the parser.", `Use ${MARKER} once.`, `<script>alert("x")</script> ${MARKER}`, `Not ${MARKER} again.`]);
		expect(JSON.stringify(await allEntries(base, B))).not.toContain(TOKEN);
	});

	it("shows the same thread after a host restart, each entry once", { timeout: TIMEOUT }, async () => {
		const { h, threadId, base } = await steered();
		await reply(h, B, threadId, "Half of the parser is done.");
		const before = await threadOf(base, B, 2);
		await h.close();
		const next = await openWaiting({}, h.store, testClock(h.clock.now() + 60_000));
		const after = await threadOf(await viewOf(next.oversight, next.store), B, 2);
		expect(after.map((entry) => entry.text)).toEqual(["Start on the parser.", "Half of the parser is done."]);
		expect(after).toEqual(before);
	});
});
