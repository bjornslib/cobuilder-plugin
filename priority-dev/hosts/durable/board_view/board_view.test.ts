// Slice 22: the host serves the boards read-only, over real Board posts of the orchestrator and of two team leads.
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { startWakeHost, testClock } from "../board_wake/wake_host.ts";
import { loadServeWebPage } from "../test_support/web_channel_modules.ts";

const TOKEN = "board-view-page-token";
/** A value that only the page redactor knows, so the stored posts and tasks still hold it. */
const SECRET = "hunter2-late-secret-value";

type Author = { address: string; kind: string; name: string; task?: string };
type ThreadRow = { id: string; channel: string; title: string; author: Author; replies: number; participants: Author[]; createdAt: number; lastAt: number; last: { author: Author; line: string } };
type Thread = { id: string; channel: string; posts: { id: string; author: Author; createdAt: number; text: string }[] };

// Board takes createdAt from the real clock and has no seam for it, so a short real wait keeps the post times apart.
const pause = () => sleep(5);

async function scene() {
	const store = join(mkdtempSync(join(tmpdir(), "board-view-")), "store.sqlite");
	const uuids = [randomUUID(), randomUUID()];
	const [leadA, leadB] = uuids.map((uuid) => `team-lead-${uuid}`) as [string, string];
	const queue = [leadA, leadB];
	const h = await startWakeHost(store, testClock(), {
		route: {
			start: async () => {
				const childId = queue.shift()!;
				return { childId, sessionFile: `/tmp/board-view/${childId}.jsonl` };
			},
		},
	});
	onTestFinished(() => h.close());
	const taskA = `Fix the reader queue for ${SECRET} in the parser, and keep every old test of the writer green\nSecond line of the task.`;
	await h.startTeamLead(taskA);
	await h.startTeamLead("Update the writer");
	const serveWebPage = await loadServeWebPage();
	const gateway = await serveWebPage({ host: h.oversight, storeFile: store, token: TOKEN, port: 0, redact: (text: string) => text.replaceAll(SECRET, "[redacted]") } as Parameters<typeof serveWebPage>[0]);
	onTestFinished(() => gateway.close());

	const request = (path: string, init: { method?: string; token?: string | null; body?: string } = {}) => {
		const token = init.token === undefined ? TOKEN : init.token;
		return fetch(`http://127.0.0.1:${gateway.port}${path}`, {
			method: init.method ?? "GET",
			headers: token === null ? {} : { authorization: `Bearer ${token}` },
			...(init.body === undefined ? {} : { body: init.body }),
		});
	};
	const json = async <T>(path: string): Promise<T> => {
		const res = await request(path);
		expect(res.status, path).toBe(200);
		return (await res.json()) as T;
	};
	const savedPost = async (text: string) => {
		const found = (await h.posts()).find((post) => post.text === text);
		expect(found, `the post "${text.slice(0, 40)}" must be on the board`).toBeDefined();
		return found!;
	};
	/** A new thread of a lead, or of the orchestrator when `childId` is null. */
	const post = async (childId: string | null, channel: string, text: string, existing = false) => {
		await pause();
		const args = { action: "post", [existing ? "channel_name" : "new_channel_name"]: channel, text };
		await (childId === null ? h.orchestratorPost(args) : h.call(childId, args));
		return savedPost(text);
	};
	const reply = async (childId: string | null, threadId: string, text: string) => {
		await pause();
		const args = { action: "reply", thread_id: threadId, text };
		await (childId === null ? h.orchestratorPost(args) : h.call(childId, args));
		return savedPost(text);
	};
	const rows = async () => (await json<{ threads: ThreadRow[] }>("/api/board")).threads;
	// The lead threads that the host opens at each start are not part of these scenes.
	const atStart = new Set((await rows()).map((row) => row.id));
	const board = async () => (await rows()).filter((row) => !atStart.has(row.id));
	const thread = (id: string) => json<Thread>(`/api/board/thread/${encodeURIComponent(id)}`);
	return { h, leadA, leadB, uuids, taskA, request, post, reply, board, thread };
}

/** `shown` is the first line of `full`, cut to at most 80 characters. */
function expectFirstLine(shown: string, full: string) {
	const line = full.split("\n")[0]!;
	expect(shown.length).toBeLessThanOrEqual(80);
	expect(shown).not.toContain("\n");
	if (line.length <= 80) expect(shown).toBe(line);
	else expect(shown.startsWith(line.slice(0, 70)), shown).toBe(true);
}

describe("GET /api/board", () => {
	it("is empty when nobody has posted", async () => {
		const s = await scene();
		expect(await s.board()).toEqual([]);
	});

	it("gives one row for each thread, newest lastAt first, with first lines, replies, and participants", async () => {
		const s = await scene();
		const firstText = `-BLOCKER: ${"the parser refuses the new format ".repeat(4)}\nMore detail.`;
		const first = await s.post(s.leadA, "findings", firstText);
		const second = await s.post(s.leadB, "findings", "The writer uses the old format.", true);
		const lastText = `-REPLY: ${"use the new format in the writer too ".repeat(4)}\nThen run the tests.`;
		await s.reply(s.leadB, first.threadId, "I see it too.");
		await s.reply(s.leadB, first.threadId, "Still there.");
		const last = await s.reply(null, first.threadId, lastText);

		const rows = await s.board();
		expect(rows.map((row) => row.id)).toEqual([first.threadId, second.threadId]);
		const [top, other] = rows as [ThreadRow, ThreadRow];
		expect(Object.keys(top).sort()).toEqual(["author", "channel", "createdAt", "id", "last", "lastAt", "participants", "replies", "title"]);
		expect(top.channel).toBe("findings");
		expectFirstLine(top.title, firstText);
		expect(top.author.address).toBe(first.author);
		expect(top.replies).toBe(3);
		expect(top.participants.map((author) => author.address).sort()).toEqual([first.author, second.author, last.author].sort());
		expect(top.last.author.address).toBe("/root");
		expectFirstLine(top.last.line, lastText);
		expect(typeof top.createdAt).toBe("number");
		expect(top.lastAt).toBeGreaterThan(top.createdAt);
		expect(top.lastAt).toBeGreaterThan(other.lastAt);

		expect(other).toMatchObject({ title: "The writer uses the old format.", replies: 0, last: { line: "The writer uses the old format." } });
		expect(other.participants.map((author) => author.address)).toEqual([second.author]);
		expect(other.lastAt).toBe(other.createdAt);
	});

	it("names each author: the orchestrator, and each team lead with the first line of its task", async () => {
		const s = await scene();
		const first = await s.post(s.leadA, "findings", "From the first lead.");
		const second = await s.reply(s.leadB, first.threadId, "From the second lead.");
		await s.reply(null, first.threadId, "From the orchestrator.");

		const [a, b, root] = (await s.thread(first.threadId)).posts.map((post) => post.author) as [Author, Author, Author];
		expect(root).toEqual({ address: "/root", kind: "orchestrator", name: "orchestrator" });
		expect(a).toMatchObject({ address: first.author, kind: "team-lead", name: `lead-${s.uuids[0]!.slice(0, 4)}` });
		expectFirstLine(a.task!, s.taskA.replace(SECRET, "[redacted]"));
		expect(b).toEqual({ address: second.author, kind: "team-lead", name: `lead-${s.uuids[1]!.slice(0, 4)}`, task: "Update the writer" });
		const [row] = await s.board();
		expect(row!.author).toEqual(a);
		expect(row!.last.author).toEqual(root);
	});

	it("redacts the title, the last line, the post text, and the task before it cuts them", async () => {
		const s = await scene();
		// The secret lies across the 80th character, so a cut before the redaction keeps a part of it.
		const titleText = `${"t".repeat(70)} ${SECRET} end\nbody ${SECRET}`;
		const first = await s.post(s.leadA, "findings", titleText);
		await s.reply(s.leadB, first.threadId, `${"l".repeat(70)} ${SECRET} end`);

		const rows = await s.board();
		const thread = await s.thread(first.threadId);
		expect(rows[0]!.title).toContain("[redac");
		expect(rows[0]!.last.line).toContain("[redac");
		expect(rows[0]!.author.task).toContain("[redacted]");
		expect(thread.posts[0]!.text).toBe(titleText.replaceAll(SECRET, "[redacted]"));
		expect(JSON.stringify([rows, thread])).not.toContain("hunter2");
	});
});

describe("GET /api/board/thread/<id>", () => {
	it("gives each post of the thread, oldest first, with its whole text", async () => {
		const s = await scene();
		const firstText = `${"a long finding ".repeat(10)}\n> a quote\nThe end.`;
		const first = await s.post(s.leadA, "findings", firstText);
		await s.post(s.leadB, "findings", "Another thread.", true);
		const second = await s.reply(null, first.threadId, "The first reply.");
		const third = await s.reply(s.leadB, first.threadId, "The second reply.\nWith two lines.");

		const thread = await s.thread(first.threadId);
		expect(Object.keys(thread).sort()).toEqual(["channel", "id", "posts"]);
		expect(thread).toMatchObject({ id: first.threadId, channel: "findings" });
		expect(thread.posts.map((post) => [post.id, post.author.address, post.text])).toEqual([
			[first.messageId, first.author, firstText],
			[second.messageId, "/root", "The first reply."],
			[third.messageId, third.author, "The second reply.\nWith two lines."],
		]);
		const times = thread.posts.map((post) => post.createdAt);
		expect(times.every((time) => typeof time === "number")).toBe(true);
		expect(times).toEqual([...times].sort((x, y) => x - y));
		const row = (await s.board()).find((candidate) => candidate.id === first.threadId)!;
		expect([row.createdAt, row.lastAt]).toEqual([times[0], times[2]]);
	});

	it("answers 404 for an unknown id", async () => {
		const s = await scene();
		const first = await s.post(s.leadA, "findings", "The one thread.");
		expect((await s.thread(first.threadId)).posts).toHaveLength(1);
		const res = await s.request("/api/board/thread/no-such-thread");
		expect(res.status).toBe(404);
		expect(await res.text()).not.toContain("The one thread.");
	});
});

describe("the board routes only read", () => {
	it("refuses both routes without the page token: 401 and no post", async () => {
		const s = await scene();
		const first = await s.post(s.leadA, "findings", "A private finding.");
		for (const path of ["/api/board", `/api/board/thread/${encodeURIComponent(first.threadId)}`]) {
			expect((await s.request(path)).status, path).toBe(200);
			for (const token of [null, "wrong-token"]) {
				const res = await s.request(path, { token });
				expect(res.status, path).toBe(401);
				expect(await res.text()).not.toContain("A private finding.");
			}
		}
	});

	it("gives no data to another method, and changes nothing", async () => {
		const s = await scene();
		const first = await s.post(s.leadA, "findings", "A finding that stays.");
		const paths = ["/api/board", `/api/board/thread/${encodeURIComponent(first.threadId)}`];
		for (const path of paths) expect((await s.request(path)).status, path).toBe(200);
		const before = await s.h.posts();
		for (const path of paths) {
			for (const method of ["POST", "PUT", "DELETE"]) {
				const res = await s.request(path, { method, ...(method === "DELETE" ? {} : { body: JSON.stringify({ action: "post", text: "written by the page" }) }) });
				expect([404, 405], `${method} ${path}`).toContain(res.status);
				expect(await res.text()).not.toContain("A finding that stays.");
			}
		}
		expect(await s.h.posts()).toEqual(before);
	});

	it("leaves the unread mark of each team lead, and wakes nobody", async () => {
		const s = await scene();
		const first = await s.post(s.leadA, "findings", "Read me later.");
		await s.reply(s.leadA, first.threadId, "And me.");
		await s.board();
		await s.thread(first.threadId);
		await s.board();

		const read = () => s.h.call(s.leadB, { action: "read_thread", thread_id: first.threadId });
		expect(await read()).toContain(' unread="2"');
		await s.thread(first.threadId);
		expect(await read()).toContain(' unread="0"');
		expect(await s.h.inputs()).toEqual([]);
	});
});
