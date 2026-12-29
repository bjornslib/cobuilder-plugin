import { describe, expect, it, onTestFinished } from "vitest";
import { threadOf, threadWhen, type ThreadEntry, viewOf } from "../test_support/lead_view_scene.ts";
import { TOKEN, TOKEN_NAME } from "../test_support/secret_sharing_modules.ts";
import { CHILD, lastResponseOf, stopScene } from "../test_support/stop_first_scene.ts";

// openrig-borrowings slice 3 (ADR-0065): each stop in the conversation of a lead shows how its own reading stands.

const TIMEOUT = 60_000;

async function open(scene: ReturnType<typeof stopScene>) {
	const run = await scene.open();
	onTestFinished(run.close);
	return { run, base: await viewOf(run.host, scene.storeFile) };
}

const states = (entries: ThreadEntry[]) => entries.map((entry) => entry.reading?.state);

describe("a stop in the conversation of a lead", () => {
	it("shows that its reading runs, and then that it is done", { timeout: TIMEOUT }, async () => {
		const scene = stopScene();
		const { run, base } = await open(scene);
		run.stop("m1", "hang");
		const running = await threadOf(base, CHILD, 1);
		expect(running.map(({ kind, author, text, reading }) => ({ kind, author, text, reading }))).toEqual([
			{ kind: "stop", author: "team lead", text: lastResponseOf("m1"), reading: { state: "reading" } },
		]);
		scene.release();
		const done = await threadWhen(base, CHILD, (entries) => entries[0]?.reading?.state === "read");
		expect(done.map((entry) => entry.reading)).toEqual([{ state: "read" }]);
		expect(done[0]?.n).toBe(running[0]?.n);
	});

	it("keeps its own reading state after the next stop of the lead", { timeout: TIMEOUT }, async () => {
		const scene = stopScene();
		const { run, base } = await open(scene);
		run.stop("m1", "hang");
		await run.arrived(1);
		await threadOf(base, CHILD, 1);
		run.stop("m2", { mark: "two" });
		const both = await threadWhen(base, CHILD, (entries) => entries[1]?.reading?.state === "read");
		expect(states(both)).toEqual(["reading", "read"]);
		scene.release({ error: "the model is away" });
		const ended = await threadWhen(base, CHILD, (entries) => entries[0]?.reading?.state === "not read");
		expect(states(ended)).toEqual(["not read", "read"]);
		expect(ended[0]?.reading?.cause).toContain("the model is away");
		expect(ended.map((entry) => entry.text)).toEqual([lastResponseOf("m1"), lastResponseOf("m2")]);
	});

	it("is there once after a host restart that cut off its reading, with the cause", { timeout: TIMEOUT }, async () => {
		const scene = stopScene();
		const first = await open(scene);
		first.run.stop("m1", "hang");
		await threadOf(first.base, CHILD, 1);
		await first.run.close();
		const next = await open(scene);
		const thread = await threadOf(next.base, CHILD, 1);
		expect(states(thread)).toEqual(["not read"]);
		expect(thread[0]?.reading?.cause).toMatch(/restart/i);
		expect(thread.map((entry) => entry.text)).toEqual([lastResponseOf("m1")]);
	});

	it("holds no vault value in its text or in the cause of its reading", { timeout: TIMEOUT }, async () => {
		const scene = stopScene("scripted", true);
		const { run, base } = await open(scene);
		run.stop("m1", { error: `the key ${TOKEN} was refused` });
		const thread = await threadWhen(base, CHILD, (entries) => entries[0]?.reading?.state === "not read");
		expect(thread.map((entry) => entry.text)).toEqual([`${lastResponseOf("m1")} It printed [secret:${TOKEN_NAME}].`]);
		expect(thread[0]?.reading?.cause).toContain("was refused");
		expect(JSON.stringify(thread)).not.toContain(TOKEN);
	});

	// A value that the host learns after it stored a post must not leave the view either.
	it("passes its text and its cause through the redact function of the routes", { timeout: TIMEOUT }, async () => {
		const scene = stopScene();
		const { run } = await open(scene);
		const base = await viewOf(run.host, scene.storeFile, (text) => text.replaceAll("response", "[hidden]").replaceAll("refused", "[hidden]"));
		run.stop("m1", { error: "the key was refused" });
		const thread = await threadWhen(base, CHILD, (entries) => entries[0]?.reading?.state === "not read");
		expect(thread.map((entry) => entry.text)).toEqual(["Last [hidden] of m1."]);
		expect(thread[0]?.reading?.cause).toContain("was [hidden]");
		expect(thread[0]?.reading?.cause).not.toContain("refused");
	});
});
