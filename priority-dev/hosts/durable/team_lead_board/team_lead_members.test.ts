// Slice 24 of priority-dev-board: a team lead finds another by name. Real Durable and real Board. The route is a fake that
// gives each team lead a new uuid id, and the orchestrator model calls `start_team_lead` for each input "START <json array>".
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { describe, expect, it, onTestFinished } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { LEADS, startSteerHost } from "../board_wake/steer_scene.ts";
import { testClock } from "../board_wake/wake_host.ts";
import { submitText } from "../orchestrator_board/board_scene.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, TOKEN, TOKEN_NAME, VAULT_DIR } from "../test_support/secret_sharing_modules.ts";
import { loadServeWebPage } from "../test_support/web_channel_modules.ts";
import { blockData, storeFile } from "./seat_scene.ts";
import type { BoardArgs, BridgeResult, TeamLeadBoard } from "./team_lead_board_contract.ts";

const TIMEOUT = 90_000;
const TOOL = "start_team_lead";
const START = "START ";

type Member = { name: string; address: string; state?: string; you?: boolean };
type StartArgs = { task: string; name?: string };

/** One input "START [args, ...]" gives one `start_team_lead` call for each entry, all in one answer. */
function startModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const router: FauxResponseFactory = async ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user" && text.startsWith(START)) {
			return fauxAssistantMessage((JSON.parse(text.slice(START.length)) as StartArgs[]).map((args) => fauxToolCall(TOOL, args)), { stopReason: "toolUse" });
		}
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 100 }, () => router));
	return models;
}

function machine(): ProcessPort {
	const { port } = fakeProcessPort({}, {});
	return {
		async run(argv, options) {
			if (argv[0] === "ls" && argv.at(-1) === VAULT_DIR) return { exitCode: 0, stdout: `${TOKEN_NAME}\n`, stderr: "" };
			if (argv[0] === "cat" && argv[1] === `${VAULT_DIR}/${TOKEN_NAME}`) return { exitCode: 0, stdout: `${TOKEN}\n`, stderr: "" };
			return port.run(argv, options);
		},
	};
}

/** One host run on `store`. `running` holds the ids of the team leads whose process lives. */
async function open(store = storeFile()) {
	const startOversightHost = await loadStartOversightHost();
	const redactor = (await loadCreateRedactor())({ env: {} });
	const running = new Set<string>();
	const started: string[] = [];
	let board: TeamLeadBoard | undefined;
	const route = {
		...fakeRoute().route,
		async start() {
			const childId = `team-lead-${randomUUID()}`;
			started.push(childId);
			running.add(childId);
			return { childId, sessionFile: join(mkdtempSync(join(tmpdir(), "members-")), `${childId}.jsonl`) };
		},
		running: (childId: string) => running.has(childId),
		onBoard: (next: TeamLeadBoard) => void (board = next),
	};
	const host = await startOversightHost({
		storeFile: store,
		model: SCRIPTED_MODEL,
		models: startModel(),
		route,
		ports: machine(),
		notifier: (await fakeNotifier(store)).notifier,
		secrets: { vaultDir: VAULT_DIR, redactor },
	} as Parameters<typeof startOversightHost>[0]);
	let closed = false;
	const close = async () => {
		if (!closed) await host.harness.close((await import("../test_support/transcript_reader.ts")).context);
		closed = true;
	};
	onTestFinished(close);

	/** The orchestrator's calls of `start_team_lead` in one answer: the tool results, and the id of each lead that the route started. */
	const start = async (...calls: StartArgs[]) => {
		const before = started.length;
		const view = await submitText(host.harness, host.orchestratorId, START + JSON.stringify(calls));
		const results = view.messages.flatMap((message) =>
			message.role === "toolResult" && message.toolName === TOOL ? [{ isError: message.isError === true, text: messageText(message) }] : [],
		);
		return { results: results.slice(-calls.length), ids: started.slice(before) };
	};
	const call = (childId: string, args: BoardArgs): Promise<BridgeResult> => board!.callBoard(childId, randomUUID(), args);
	const members = async (childId: string): Promise<Member[]> => {
		const result = await call(childId, { action: "members" });
		expect(result, "the members call").toMatchObject({ v: 1, ok: true });
		return (JSON.parse(blockData(result, childId)) as { members: Member[] }).members;
	};
	const teamLeads = () => (host as typeof host & { teamLeads(): { childId: string }[] }).teamLeads();
	return { host, store, redactor, running, started, start, call, members, teamLeads, close };
}
type Host = Awaited<ReturnType<typeof open>>;

/** The names of the leads, in no order. */
const leadNames = async (h: Host) => (await h.members(h.started[0]!)).slice(1).map((member) => member.name).sort();
const defaultName = (childId: string) => `lead-${childId.slice("team-lead-".length, "team-lead-".length + 4)}`;

describe("start_team_lead takes a name", () => {
	it("keeps the given name, and states the name and the board address in the result", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const { results, ids } = await h.start({ task: "Fix the parser", name: "Parser fix_2-a" });
		const [, lead] = await h.members(ids[0]!);
		expect(lead!.name).toBe("Parser fix_2-a");
		expect(results[0]!.isError, results[0]!.text).toBe(false);
		expect(results[0]!.text).toContain("Parser fix_2-a");
		expect(lead!.address).toMatch(/^\/root\//);
		expect(results[0]!.text).toContain(lead!.address);
	});

	it.each([["no name", undefined], ["an empty name", ""]])("gives lead-<4 hex of the id> for %s", { timeout: TIMEOUT }, async (_case, name) => {
		const h = await open();
		const { results, ids } = await h.start({ task: "Fix the parser", ...(name === undefined ? {} : { name }) });
		expect(ids, results[0]!.text).toHaveLength(1);
		expect(results[0]!.text).toContain(defaultName(ids[0]!));
		expect(await leadNames(h)).toEqual([defaultName(ids[0]!)]);
	});

	it("gives a taken name -2, then -3", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.start({ task: "one", name: "api" });
		const second = await h.start({ task: "two", name: "api" });
		await h.start({ task: "three", name: "api" });
		expect(second.results[0]!.text).toContain("api-2");
		expect(await leadNames(h)).toEqual(["api", "api-2", "api-3"]);
	});

	it("gives two leads two names when both starts of one answer ask for the same name", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.start({ task: "one", name: "api" }, { task: "two", name: "api" });
		expect(await leadNames(h)).toEqual(["api", "api-2"]);
	});

	it("never gives the name orchestrator or root", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.start({ task: "one", name: "orchestrator" });
		await h.start({ task: "two", name: "root" });
		expect(await leadNames(h)).toEqual(["orchestrator-2", "root-2"]);
	});

	it.each(["a/b", "<lead>", "two\nlines", "dot.name", "x".repeat(33)])("refuses the name %j, and starts nothing", { timeout: TIMEOUT }, async (name) => {
		const h = await open();
		const { results, ids } = await h.start({ task: "Fix the parser", name });
		expect(ids).toEqual([]);
		expect(h.teamLeads()).toEqual([]);
		expect(results[0]!.isError || /failure|refused/i.test(results[0]!.text), results[0]!.text).toBe(true);
		// A name of 32 characters is the longest that passes, with the same task.
		await h.start({ task: "Fix the parser", name: "y".repeat(32) });
		expect(await leadNames(h)).toEqual(["y".repeat(32)]);
	});

	it("starts two leads for one task with two names, and one lead for a repeat of task and name", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.start({ task: "Review the diff", name: "first" });
		await h.start({ task: "Review the diff", name: "second" });
		const again = await h.start({ task: "Review the diff", name: "first" });
		expect(h.started).toHaveLength(2);
		expect(again.results[0]!.text).toContain(h.started[0]!);
		expect(await leadNames(h)).toEqual(["first", "second"]);
	});

	it("keeps the name over a host restart, and reports a lead with no process as not running", { timeout: TIMEOUT }, async () => {
		const earlier = await open();
		const { ids } = await earlier.start({ task: "Fix the parser", name: "parser" });
		await earlier.close();
		const h = await open(earlier.store);
		const rows = await h.members(ids[0]!);
		expect(rows.slice(1).map(({ name, state }) => ({ name, state }))).toEqual([{ name: "parser", state: "not running" }]);
	});
});

describe("the board action members", () => {
	it("gives /root first, then each lead, also one that never called the board, with state and you, and no task text", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.start({ task: "TASK-MARK-caller", name: "caller" });
		await h.start({ task: "TASK-MARK-silent", name: "silent" });
		h.running.delete(h.started[1]!);
		const result = await h.call(h.started[0]!, { action: "members" });
		expect(result).toMatchObject({ v: 1, ok: true });
		const data = blockData(result, h.started[0]!);
		expect(data).not.toContain("TASK-MARK");
		const { members } = JSON.parse(data) as { members: Member[] };
		const [root, ...leads] = members;
		expect(root).toStrictEqual({ name: "orchestrator", address: "/root" });
		expect(leads.map(({ name, state, you }) => ({ name, state, you: you === true })).sort((a, b) => a.name.localeCompare(b.name))).toEqual([
			{ name: "caller", state: "running", you: true },
			{ name: "silent", state: "not running", you: false },
		]);
		for (const lead of leads) expect(lead.address).toMatch(/^\/root\/.+/);
		expect(new Set(leads.map((lead) => lead.address)).size).toBe(2);
	});

	it("redacts a secret value in a name", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const secret = "late-secret-value-77";
		const { ids } = await h.start({ task: "Fix the parser", name: secret });
		h.redactor.add([secret]);
		const result = await h.call(ids[0]!, { action: "members" });
		expect(result).toMatchObject({ ok: true });
		const data = blockData(result, ids[0]!);
		expect(data).not.toContain(secret);
		expect(data).toContain("[secret]");
	});

	it("gives an address that a post can name to wake that lead", { timeout: TIMEOUT }, async () => {
		const clock = testClock();
		const h = await startSteerHost(storeFile(), clock);
		onTestFinished(() => h.close());
		const [author] = LEADS;
		const answer = await h.call(author, { action: "members" }).catch((error: Error) => error.message);
		expect(answer, "the members call").toContain("<board-data");
		const listed = JSON.parse(/\n(.*)\n/.exec(answer)![1]!) as string;
		const other = (JSON.parse(listed) as { members: Member[] }).members.find((member) => member.address !== "/root" && member.you !== true);
		expect(other, "members must list another team lead").toBeDefined();
		const woken = LEADS.find((lead) => h.addresses[lead] === other!.address);
		await h.call(author, { action: "post", new_channel_name: "findings", text: "for you", agents_to_notify: [other!.address] });
		for (let i = 0; i < 50 && h.steers.length === 0; i++) {
			clock.advance(5000);
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		expect(h.steers.map((steer) => steer.childId)).toEqual([woken]);
	});
});

/** Each object of a board result that has an `author`. */
function authored(value: unknown): { author: string; author_name?: string }[] {
	if (typeof value !== "object" || value === null) return [];
	const own = typeof (value as { author?: unknown }).author === "string" ? [value as { author: string; author_name?: string }] : [];
	return [...own, ...Object.values(value).flatMap(authored)];
}

describe("author_name in the board results of a lead", () => {
	it("stands beside author on each post of read_thread, read_post, search_posts, and list_threads", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.start({ task: "one", name: "writer" });
		await h.start({ task: "two", name: "reader" });
		const [writer, reader] = h.started as [string, string];
		const names: Record<string, string> = Object.fromEntries((await h.members(writer)).map((member) => [member.address, member.name]));
		const posted = await h.call(writer, { action: "post", new_channel_name: "findings", text: "first finding" });
		const threadId = (JSON.parse(blockData(posted, writer)) as { thread_id?: string; message_id?: string }).thread_id!;
		await h.call(reader, { action: "reply", thread_id: threadId, text: "second finding" });
		const calls: BoardArgs[] = [
			{ action: "read_thread", thread_id: threadId },
			{ action: "read_post", message_id: threadId },
			{ action: "search_posts", query: "finding" },
			{ action: "list_threads", channel_name: "findings" },
		];
		for (const args of calls) {
			const posts = authored(JSON.parse(blockData(await h.call(reader, args), reader)));
			expect(posts.length, `${args.action} must hold posts`).toBeGreaterThan(0);
			expect(posts.map((post) => post.author_name), args.action).toEqual(posts.map((post) => names[post.author]));
		}
	});

	// Contract of team_lead_board/author_names.ts: withAuthorNames(resultText, nameOf(address)) gives the new result text.
	it("leaves a result that is not JSON as it is", async () => {
		const withAuthorNames = await exportOf<(text: string, nameOf: (address: string) => string | undefined) => string>("../team_lead_board/author_names.ts", "withAuthorNames");
		const text = 'The board is busy. {"author":"/root"';
		expect(withAuthorNames(text, () => "x")).toBe(text);
		expect(JSON.parse(withAuthorNames('{"posts":[{"author":"/root"}]}', () => "orchestrator"))).toEqual({ posts: [{ author: "/root", author_name: "orchestrator" }] });
	});
});

describe("the board view", () => {
	it("shows the names that the leads were started with", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const { ids } = await h.start({ task: "Fix the parser", name: "parser" });
		expect(ids).toHaveLength(1);
		const serveWebPage = await loadServeWebPage();
		const gateway = await serveWebPage({ host: h.host, storeFile: h.store, token: "members-token", port: 0 } as Parameters<typeof serveWebPage>[0]);
		onTestFinished(() => gateway.close());
		const threads = async () => {
			const res = await fetch(`http://127.0.0.1:${gateway.port}/api/board`, { headers: { authorization: "Bearer members-token" } });
			return ((await res.json()) as { threads: { id: string; author: { name: string } }[] }).threads;
		};
		// The lead thread that the host opens at the start is not part of this scene.
		const atStart = new Set((await threads()).map((thread) => thread.id));
		await h.call(ids[0]!, { action: "post", new_channel_name: "findings", text: "found it" });
		const posted = (await threads()).filter((thread) => !atStart.has(thread.id));
		expect(posted.map((thread) => thread.author.name)).toEqual(["parser"]);
	});
});
